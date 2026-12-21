#include <chrono>
#include <cmath>
#include <cstdio>
#include <vector>
double scalar(int n) {
 double x=1;
 for(int i=0;i<n;i++){x=x*1.00000011920929+i*1e-7;if(x>1000)x-=999.5;}
 return x;
}
double vector4(int n) {
 double x=1,y=2,z=3,w=4;
 for(int i=0;i<n;i++){
  const double a=x*1.0000001+y*1e-6,b=y*.9999999-z*1e-6,c=z*1.0000002+w*1e-6,d=w*.9999998-x*1e-6;
  x=a;y=b;z=c;w=d;
 }
 return x+y+z+w;
}
double record(int n) {
 double x=1,y=2,vx=.01,vy=.02;
 for(int i=0;i<n;i++){
  const double a=x+vx,b=y+vy,c=vx*.999999+y*1e-6,d=vy*.999998-x*1e-6;
  x=a;y=b;vx=c;vy=d;
 }
 return x+y+vx+vy;
}
double spectral(int n) {
 using Vec=std::vector<double>;
 auto mul=[n](const Vec& v,bool transpose){
  Vec out(n);
  for(int i=0;i<n;i++)for(int j=0;j<n;j++){
   const int d=i+j;
   out[i]+=(1./(d*(d+1)/2+(transpose?j:i)+1))*v[j];
  }
  return out;
 };
 Vec u(n,1),v;
 for(int k=0;k<10;k++){v=mul(mul(u,false),true);u=mul(mul(v,false),true);}
 double a=0,b=0;
 for(int i=0;i<n;i++){a+=u[i]*v[i];b+=v[i]*v[i];}
 return std::sqrt(a/b);
}
int main(){
 using Clock=std::chrono::steady_clock;
 double (*ops[])(int)={scalar,vector4,record,spectral};
 volatile int counts[]={20000,75000,75000,100};
 for(int k=0;k<4;k++)for(int i=0;i<12;i++){
  auto start=Clock::now();
  double value=ops[k](counts[k]);
  double ms=std::chrono::duration<double,std::milli>(Clock::now()-start).count();
  std::printf("[%.17g,%.9g]\n",value,ms);
 }
}
