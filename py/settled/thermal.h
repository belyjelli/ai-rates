// Read the hottest exposed sensor on the selected AMD device.
// Return EX_TEMPFAIL even on telemetry failure, before submitting more GPU work.
#include <ctype.h>
#include <glob.h>
#include <limits.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static long peak_millicelsius;

static int read_millidegrees(const char *path, long *out) {
    FILE *f=fopen(path,"r");
    char line[64], *end;
    if(!f) return 0;
    int ok=fgets(line,sizeof line,f)!=NULL;
    fclose(f);
    if(!ok) return 0;
    long value=strtol(line,&end,10);
    if(end==line) return 0;
    while(isspace((unsigned char)*end)) end++;
    if(*end || value<=0 || value>130000) return 0;
    *out=value;
    return 1;
}

static void check_temperature(int starting) {
    const char *dir=getenv("SETTLED_HWMON");
    if(!dir) dir="/run/settled-hwmon";
    char path[PATH_MAX], name[32];
    if(snprintf(path,sizeof path,"%s/name",dir)>=(int)sizeof path) exit(75);
    FILE *file=fopen(path,"r");
    if(!file || !fgets(name,sizeof name,file) || strcmp(name,"amdgpu\n")!=0) {
        fprintf(stderr,"AMD thermal telemetry unavailable\n"); exit(75);
    }
    fclose(file);
    if(snprintf(path,sizeof path,"%s/temp*_input",dir)>=(int)sizeof path) exit(75);
    glob_t sensors={0};
    if(glob(path,0,NULL,&sensors)!=0) {
        fprintf(stderr,"AMD temperature sensor unavailable\n"); exit(75);
    }
    for(size_t i=0;i<sensors.gl_pathc;i++){
        long value;
        if(!read_millidegrees(sensors.gl_pathv[i],&value)){
            fprintf(stderr,"invalid AMD thermal telemetry\n"); exit(75);
        }
        if(value>peak_millicelsius) peak_millicelsius=value;
        if(value>=65000 || (starting && value>60000)){
            fprintf(stderr,"AMD thermal deferral at %.1f C\n",value/1000.);
            exit(75);
        }
    }
    globfree(&sensors);
}
