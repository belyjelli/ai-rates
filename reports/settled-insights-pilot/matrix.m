// clang -O2 -fobjc-arc -framework Foundation -framework Metal matrix.m -o /tmp/insights-matrix
// Run from this directory: /tmp/insights-matrix
#import <Foundation/Foundation.h>
#import <Metal/Metal.h>
#import <QuartzCore/QuartzCore.h>
#import <time.h>

static double millis(void) {
    return clock_gettime_nsec_np(CLOCK_MONOTONIC_RAW) / 1e6;
}
static double reference(const float *x, int i, int j, int *count) {
    double a=0, b=0, aa=0, bb=0, ab=0;
    int n=0;
    for (int d=0; d<30; d++) {
        double l=x[30*i+d], r=x[30*j+d];
        if (!isfinite(l) || !isfinite(r)) continue;
        n++;
        double dl=l-a, dr=r-b;
        a+=dl/n; b+=dr/n;
        aa+=dl*(l-a); bb+=dr*(r-b); ab+=dl*(r-b);
    }
    *count=n;
    return n>=20 && aa>0 && bb>0 ? ab/sqrt(aa*bb) : NAN;
}
int main(void) { @autoreleasepool {
    NSError *error=nil;
    NSData *data=[NSData dataWithContentsOfFile:@"sample.json"];
    if (!data) return 1;
    NSArray *series=[NSJSONSerialization JSONObjectWithData:data options:0 error:&error][@"series"];
    int width=(int)series.count;
    if (width<2) return 1;
    NSMutableData *input=[NSMutableData dataWithLength:width*30*sizeof(float)];
    float *x=input.mutableBytes;
    for (int i=0;i<width;i++) {
        NSArray *values=series[i][@"values"];
        if (values.count!=30) return 1;
        for (int d=0;d<30;d++) x[30*i+d]=values[d]==NSNull.null ? NAN : [values[d] floatValue];
    }
    id<MTLDevice> device=nil;
    for (id<MTLDevice> candidate in MTLCopyAllDevices())
        if ([candidate.name containsString:@"AMD"]) { device=candidate; break; }
    if (!device) { NSLog(@"AMD Metal device unavailable"); return 2; }
    NSString *src=@"#include <metal_stdlib>\nusing namespace metal;\n"
    "kernel void corr(device const float*x [[buffer(0)]], device float2*out [[buffer(1)]], constant uint&w [[buffer(2)]], uint t [[thread_position_in_grid]]) {"
    "if(t>=w*w)return; uint i=t/w,j=t%w,n=0; float a=0,b=0,aa=0,bb=0,ab=0;"
    "for(uint d=0;d<30;d++){float l=x[30*i+d],r=x[30*j+d];if(!isfinite(l)||!isfinite(r))continue;"
    "n++;float dl=l-a,dr=r-b;a+=dl/n;b+=dr/n;aa+=dl*(l-a);bb+=dr*(r-b);ab+=dl*(r-b);}"
    "out[t]=float2(n>=20&&aa>0&&bb>0?ab/sqrt(aa*bb):NAN,n);}";
    MTLCompileOptions *options=[MTLCompileOptions new];
    options.fastMathEnabled=NO;
    id<MTLLibrary> lib=[device newLibraryWithSource:src options:options error:&error];
    if (!lib) { NSLog(@"%@",error); return 2; }
    id<MTLComputePipelineState> pipe=[device newComputePipelineStateWithFunction:[lib newFunctionWithName:@"corr"] error:&error];
    if (!pipe) { NSLog(@"%@",error); return 2; }
    id<MTLCommandQueue> queue=[device newCommandQueue];
    NSMutableArray *cpuTimes=[NSMutableArray array], *gpuTimes=[NSMutableArray array], *cells=[NSMutableArray array];
    double maxError=0;
    int size=width*width;
    double cpu[size]; int counts[size];
    for(int run=0;run<32;run++) { @autoreleasepool {
        double begin=millis();
        for(int k=0;k<size;k++) cpu[k]=reference(x,k/width,k%width,&counts[k]);
        double cpuMs=millis()-begin;
        begin=millis();
        id<MTLBuffer> in=[device newBufferWithBytes:x length:input.length options:MTLResourceStorageModeShared];
        id<MTLBuffer> out=[device newBufferWithLength:size*2*sizeof(float) options:MTLResourceStorageModeShared];
        id<MTLCommandBuffer> cmd=[queue commandBuffer];
        id<MTLComputeCommandEncoder> enc=[cmd computeCommandEncoder];
        [enc setComputePipelineState:pipe]; [enc setBuffer:in offset:0 atIndex:0]; [enc setBuffer:out offset:0 atIndex:1];
        [enc setBytes:&width length:sizeof(width) atIndex:2];
        NSUInteger group=MIN(64,pipe.maxTotalThreadsPerThreadgroup);
        [enc dispatchThreadgroups:MTLSizeMake((size+group-1)/group,1,1) threadsPerThreadgroup:MTLSizeMake(group,1,1)];
        [enc endEncoding]; [cmd commit]; [cmd waitUntilCompleted];
        if(cmd.status!=MTLCommandBufferStatusCompleted) { NSLog(@"%@",cmd.error); return 3; }
        const float *results=out.contents;
        float copy[2*size]; memcpy(copy,results,sizeof(copy));
        double gpuMs=millis()-begin;
        if(run) { [cpuTimes addObject:@(cpuMs)]; [gpuTimes addObject:@(gpuMs)]; }
        for(int k=0;k<size;k++){
            double r=copy[2*k];
            if(copy[2*k+1]!=counts[k] || isnan(r)!=isnan(cpu[k]) || (!isnan(r) && (!isfinite(r)||fabs(r-cpu[k])>1e-5))) return 4;
            if(isfinite(r)) maxError=fmax(maxError,fabs(r-cpu[k]));
            if(run==31 && k/width<k%width) [cells addObject:@{@"a":series[k/width][@"name"],@"b":series[k%width][@"name"],@"sharedDays":@(counts[k]),@"pearson":isnan(r)?NSNull.null:@(r)}];
        }
    }}
    NSDictionary *report=@{@"gpu":device.name,@"gpuMedianMs":[gpuTimes sortedArrayUsingSelector:@selector(compare:)][15],@"cpuMedianMs":[cpuTimes sortedArrayUsingSelector:@selector(compare:)][15],@"maxAbsoluteError":@(maxError),@"minimumSharedDays":@20,@"cells":cells};
    NSData *output=[NSJSONSerialization dataWithJSONObject:report options:NSJSONWritingPrettyPrinted error:&error];
    if(![output writeToFile:@"matrix.json" atomically:YES]) return 1;
    NSLog(@"%@, GPU %@ ms, CPU %@ ms",device.name,report[@"gpuMedianMs"],report[@"cpuMedianMs"]);
    return 0;
}}
