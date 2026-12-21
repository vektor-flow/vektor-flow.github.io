import math,json,time
def scalar(n):
    x=1.
    for i in range(n):
        x=x*1.00000011920929+i*0.0000001
        if x>1000: x-=999.5
    return x
def vector(n):
    x,y,z,w=1.,2.,3.,4.
    for i in range(n):
        x,y,z,w=x*1.0000001+y*1e-6,y*.9999999-z*1e-6,z*1.0000002+w*1e-6,w*.9999998-x*1e-6
    return x+y+z+w
def record(n):
    x,y,vx,vy=1.,2.,.01,.02
    for i in range(n):
        x,y,vx,vy=x+vx,y+vy,vx*.999999+y*1e-6,vy*.999998-x*1e-6
    return x+y+vx+vy
def spectral(n):
    def mul(v,transpose):
        out=[0.]*n
        for i in range(n):
            total=0.
            for j in range(n):
                d=i+j
                total+=(1./(d*(d+1)/2+(j if transpose else i)+1))*v[j]
            out[i]=total
        return out
    u=[1.]*n
    for k in range(10):
        v=mul(mul(u,False),True)
        u=mul(mul(v,False),True)
    a=b=0.
    for x,y in zip(u,v):
        a+=x*y
        b+=y*y
    return math.sqrt(a/b)
if __name__=='__main__':
    for op,n in [(scalar,20000),(vector,75000),(record,75000),(spectral,100)]:
        for i in range(12):
            start=time.perf_counter_ns()
            v=op(n)
            print(json.dumps([v,(time.perf_counter_ns()-start)/1e6]))
