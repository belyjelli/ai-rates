#include <EGL/egl.h>
#include <GLES3/gl31.h>
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include "thermal.h"

enum operation { MATRIX, SUM, FORWARD };

static GLuint setup(enum operation mode) {
    EGLDisplay display = eglGetDisplay(EGL_DEFAULT_DISPLAY);
    if (!eglInitialize(display, NULL, NULL)) { fprintf(stderr,"EGL init %x\n",eglGetError()); exit(2); }
    EGLint configAttrs[] = {EGL_RENDERABLE_TYPE,EGL_OPENGL_ES3_BIT,EGL_SURFACE_TYPE,EGL_PBUFFER_BIT,EGL_NONE};
    EGLConfig config;
    EGLint count;
    if (!eglChooseConfig(display,configAttrs,&config,1,&count) || !count) exit(2);
    EGLint attrs[] = {EGL_CONTEXT_CLIENT_VERSION,3,EGL_NONE};
    EGLContext context = eglCreateContext(display,config,EGL_NO_CONTEXT,attrs);
    if (!eglMakeCurrent(display,EGL_NO_SURFACE,EGL_NO_SURFACE,context)) exit(2);
    const char *renderer = (const char *)glGetString(GL_RENDERER);
    fprintf(stderr,"renderer=%s\n",renderer);
    if (!strstr(renderer,"AMD") && !strstr(renderer,"Radeon")) exit(2);
    const char *source =
        "#version 310 es\nlayout(local_size_x=8,local_size_y=8) in;"
        "layout(std430,binding=0) readonly buffer X {highp float x[];};"
        "layout(std430,binding=1) writeonly buffer R {highp vec2 r[];};uniform highp uint width,baseGroup;"
        "void main(){highp uint i=gl_GlobalInvocationID.y+baseGroup*8u,j=gl_GlobalInvocationID.x;"
        "if(i>=width||j>=width||j<i)return;highp float n=0.,a=0.,b=0.,aa=0.,bb=0.,ab=0.;"
        "for(uint d=0u;d<30u;d++){highp float l=x[i*30u+d],v=x[j*30u+d];"
        "if(isnan(l)||isnan(v))continue;n++;highp float dl=l-a,dv=v-b;"
        "a+=dl/n;b+=dv/n;aa+=dl*(l-a);bb+=dv*(v-b);ab+=dl*(v-b);}"
        "highp vec2 outval=vec2(n>=20.&&aa>0.&&bb>0.?ab/sqrt(aa*bb):uintBitsToFloat(0x7fc00000u),n);"
        "r[i*width+j]=outval;if(i!=j)r[j*width+i]=outval;}";
    if (mode==SUM) source =
        "#version 310 es\nlayout(local_size_x=128) in;"
        "layout(std430,binding=0) readonly buffer X {highp uvec2 x[];};"
        "layout(std430,binding=1) writeonly buffer R {highp uvec4 sums[];};"
        "uniform highp uint baseGroup;shared highp uvec4 subtotal[128];"
        "void main(){uint lane=gl_LocalInvocationID.x;highp uvec2 v=x[gl_GlobalInvocationID.x+baseGroup*128u];"
        "bool shortSide=(v.y & 0x80000000u)!=0u;v.y &= 0x7fffffffu;"
        "subtotal[lane]=shortSide?uvec4(0u,0u,v):uvec4(v,0u,0u);barrier();"
        "for(uint k=64u;k>0u;k/=2u){if(lane<k){highp uvec4 a=subtotal[lane],b=subtotal[lane+k];"
        "highp uvec4 sum=a+b;sum.y+=uint(sum.x<a.x);sum.w+=uint(sum.z<a.z);subtotal[lane]=sum;}barrier();}"
        "if(lane==0u)sums[gl_WorkGroupID.x+baseGroup]=subtotal[0];}";
    if (mode==FORWARD) source =
        "#version 310 es\nlayout(local_size_x=64) in;"
        "layout(std430,binding=0) readonly buffer X {highp float x[];};"
        "layout(std430,binding=1) writeonly buffer R {highp float rate[];};uniform highp uint width,baseGroup;"
        "void main(){uint i=gl_GlobalInvocationID.x+baseGroup*64u;if(i>=width)return;uint base=i*49u;"
        "highp float total=0.,hours=0.;for(uint j=0u;j<24u;j++){"
        "total+=x[base+j*2u];hours+=x[base+j*2u+1u];}"
        "rate[i]=abs(hours-x[base+48u])<1e-6?total:uintBitsToFloat(0x7fc00000u);}";
    GLuint shader = glCreateShader(GL_COMPUTE_SHADER);
    glShaderSource(shader,1,&source,NULL);
    glCompileShader(shader);
    GLint ok;
    glGetShaderiv(shader,GL_COMPILE_STATUS,&ok);
    if (!ok) { char log[4096]; glGetShaderInfoLog(shader,sizeof log,NULL,log); fprintf(stderr,"%s",log); exit(3); }
    GLuint program=glCreateProgram();
    glAttachShader(program,shader); glLinkProgram(program);
    glGetProgramiv(program,GL_LINK_STATUS,&ok);
    if (!ok) exit(3);
    glUseProgram(program);
    return program;
}
int main(int argc, char **argv) {
    enum operation mode=MATRIX;
    if(argc==3 && strcmp(argv[1],"sum")==0) mode=SUM;
    else if(argc==3 && strcmp(argv[1],"forward")==0) mode=FORWARD;
    else if(argc!=2) return 1;
    int width=atoi(argv[argc-1]);
    if(width<1 || width>(mode==MATRIX?4096:32768)) return 1;
    size_t input=(size_t)width*30*sizeof(float), bytes=(size_t)width*width*2*sizeof(float);
    if(mode==SUM){input=(size_t)width*128*8;bytes=(size_t)width*16;}
    if(mode==FORWARD){input=(size_t)width*49*sizeof(float);bytes=(size_t)width*sizeof(float);}
    void *values=malloc(input);
    if(!values || fread(values,1,input,stdin)!=input) return 1;
    check_temperature(1);
    GLuint program=setup(mode), buffers[2];
    glGenBuffers(2,buffers);
    glBindBufferBase(GL_SHADER_STORAGE_BUFFER,0,buffers[0]);
    glBufferData(GL_SHADER_STORAGE_BUFFER,input,values,GL_STATIC_DRAW);
    free(values);
    glBindBufferBase(GL_SHADER_STORAGE_BUFFER,1,buffers[1]);
    glBufferData(GL_SHADER_STORAGE_BUFFER,bytes,NULL,GL_STATIC_READ);
    // Allow only one bounded tile in flight; a submitted tile can finish after a stop.
    unsigned groups=mode==SUM?(unsigned)width:mode==FORWARD?(unsigned)(width+63)/64:(unsigned)(width+7)/8;
    unsigned per_tile=mode==MATRIX?1:64;
    GLint offset=glGetUniformLocation(program,"baseGroup");
    if(mode!=SUM) glUniform1ui(glGetUniformLocation(program,"width"),width);
    for(unsigned base=0;base<groups;base+=per_tile){
        unsigned n=groups-base<per_tile?groups-base:per_tile;
        check_temperature(0);
        glUniform1ui(offset,base);
        if(mode==MATRIX) glDispatchCompute(groups,n,1);
        else glDispatchCompute(n,1,1);
        GLsync fence=glFenceSync(GL_SYNC_GPU_COMMANDS_COMPLETE,0);
        if(!fence) return 3;
        GLenum state;
        do {
            state=glClientWaitSync(fence,GL_SYNC_FLUSH_COMMANDS_BIT,10000000);
            if(state==GL_WAIT_FAILED) return 3;
            check_temperature(0);
        } while(state==GL_TIMEOUT_EXPIRED);
        glDeleteSync(fence);
    }
    glMemoryBarrier(GL_BUFFER_UPDATE_BARRIER_BIT);
    const void *result=glMapBufferRange(GL_SHADER_STORAGE_BUFFER,0,bytes,GL_MAP_READ_BIT);
    if(!result || glGetError()!=GL_NO_ERROR || fwrite(result,1,bytes,stdout)!=bytes) return 3;
    check_temperature(0);
    fprintf(stderr,"AMD peak sensor %.1f C\n",peak_millicelsius/1000.);
    return glUnmapBuffer(GL_SHADER_STORAGE_BUFFER) ? 0 : 3;
}
