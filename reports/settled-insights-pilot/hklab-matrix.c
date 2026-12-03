// Read six rows of 30 complete daily outcomes from stdin. Requires Mesa EGL and OpenGL ES 3.1.
#include <EGL/egl.h>
#include <GLES3/gl31.h>
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

enum { days = 30, runs = 11 };
static double ms(void) {
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return 1000.0*t.tv_sec + t.tv_nsec/1e6;
}
static int compare(const void *a, const void *b) {
    double x = *(const double *)a, y = *(const double *)b;
    return (x > y) - (x < y);
}
static GLuint setup(void) {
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
    printf("renderer=%s\n",renderer);
    if (!strstr(renderer,"AMD") && !strstr(renderer,"Radeon")) exit(2);
    const char *source = "#version 310 es\nlayout(local_size_x=8,local_size_y=8) in;"
        "layout(std430,binding=0) readonly buffer X {highp float x[];};"
        "layout(std430,binding=1) writeonly buffer R {highp float r[];};uniform highp uint width;"
        "void main(){highp uint i=gl_GlobalInvocationID.y,j=gl_GlobalInvocationID.x;"
        "if(i>=width||j>=width||j<i)return;highp float sum=0.;"
        "for(uint d=0u;d<30u;d++)sum+=x[i*30u+d]*x[j*30u+d];"
        "r[i*width+j]=sum;if(i!=j)r[j*width+i]=sum;}";
    GLuint shader = glCreateShader(GL_COMPUTE_SHADER);
    glShaderSource(shader,1,&source,NULL);
    glCompileShader(shader);
    GLint ok;
    glGetShaderiv(shader,GL_COMPILE_STATUS,&ok);
    if (!ok) { char log[4096]; glGetShaderInfoLog(shader,sizeof log,NULL,log); puts(log); exit(3); }
    GLuint program=glCreateProgram();
    glAttachShader(program,shader); glLinkProgram(program);
    glGetProgramiv(program,GL_LINK_STATUS,&ok);
    if (!ok) exit(3);
    glUseProgram(program);
    return program;
}
int main(void) {
    GLuint program=setup();
    int widths[]={6,32,128,256,512,1024};
    puts("series,cpu_ms,gpu_ms,max_abs_error");
    for(unsigned w=0;w<sizeof widths/sizeof widths[0];w++){
        int n=widths[w];
        size_t bytes=(size_t)n*n*sizeof(float);
        float *x=malloc(n*days*sizeof(float)),*cpu=malloc(bytes),*gpu=malloc(bytes);
        if (!x || !cpu || !gpu) return 1;
        for(int i=0;i<n;i++){
            double sum=0,ss=0;
            for(int d=0;d<days;d++){
                float *v=&x[i*days+d];
                if(n==6){if(scanf("%f",v)!=1 || !isfinite(*v)) return 1;}
                else *v=(float)rand()/RAND_MAX-0.5f;
                sum+=*v;
            }
            for(int d=0;d<days;d++){double z=x[i*days+d]-sum/days; ss+=z*z;}
            if(ss==0) return 1;
            for(int d=0;d<days;d++) x[i*days+d]=(x[i*days+d]-sum/days)/sqrt(ss);
        }
        GLuint buffers[2]; glGenBuffers(2,buffers);
        for(int b=0;b<2;b++){
            glBindBufferBase(GL_SHADER_STORAGE_BUFFER,b,buffers[b]);
            glBufferData(GL_SHADER_STORAGE_BUFFER,b?bytes:n*days*sizeof(float),NULL,GL_DYNAMIC_COPY);
        }
        glUniform1ui(glGetUniformLocation(program,"width"),n);
        double ct[runs],gt[runs],maxError=0;
        for(int run=-1;run<runs;run++){
            double start=ms();
            #pragma omp parallel for num_threads(2) schedule(static,1)
            for(int i=0;i<n;i++) for(int j=i;j<n;j++){
                float sum=0;
                #pragma omp simd reduction(+:sum)
                for(int d=0;d<days;d++) sum+=x[i*days+d]*x[j*days+d];
                cpu[i*n+j]=cpu[j*n+i]=sum;
            }
            double middle=ms();
            glBindBuffer(GL_SHADER_STORAGE_BUFFER,buffers[0]);
            glBufferSubData(GL_SHADER_STORAGE_BUFFER,0,n*days*sizeof(float),x);
            glDispatchCompute((n+7)/8,(n+7)/8,1);
            glMemoryBarrier(GL_BUFFER_UPDATE_BARRIER_BIT);
            glBindBuffer(GL_SHADER_STORAGE_BUFFER,buffers[1]);
            const void *result=glMapBufferRange(GL_SHADER_STORAGE_BUFFER,0,bytes,GL_MAP_READ_BIT);
            if(!result) return 3;
            memcpy(gpu,result,bytes);
            if(!glUnmapBuffer(GL_SHADER_STORAGE_BUFFER) || glGetError()!=GL_NO_ERROR) return 3;
            double stop=ms();
            if(run>=0){ct[run]=middle-start; gt[run]=stop-middle;}
            for(int k=0;k<n*n;k++){
                double diff=fabs(cpu[k]-gpu[k]);
                if(!isfinite(diff) || diff>1e-5) return 4;
                maxError=fmax(maxError,diff);
            }
        }
        qsort(ct,runs,sizeof(double),compare); qsort(gt,runs,sizeof(double),compare);
        printf("%d,%.5f,%.5f,%.9g\n",n,ct[runs/2],gt[runs/2],maxError);
        glDeleteBuffers(2,buffers); free(x); free(cpu); free(gpu);
    }
}
