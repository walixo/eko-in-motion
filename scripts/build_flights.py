"""Build web/flights.json and web/airport.json.

Departure times are typed in from a Lagos Traffic Radio post for Monday 28 September 2026.
The paths are invented: take-off to the south, then a turn towards the destination.
python scripts/build_flights.py fetch   first downloads the runway and taxiway map
"""
import sys,math
import pyarrow.parquet as pq,shapely
from common import *
if 'fetch' in sys.argv:
  import pyarrow.dataset as ds,pyarrow.fs as fs,pyarrow.compute as pc
  from fetch import RELEASE
  F=lambda k:pc.field('bbox',k)
  t=ds.dataset(f'overturemaps-us-west-2/release/{RELEASE}/theme=base/type=infrastructure/',filesystem=fs.S3FileSystem(anonymous=True,region='us-west-2'),format='parquet').to_table(columns=['subtype','class','names','geometry'],filter=(F('xmin')<3.36)&(F('xmax')>3.28)&(F('ymin')<6.62)&(F('ymax')>6.54))
  WORK.mkdir(exist_ok=True);pq.write_table(t,WORK/'air.pq')
AIRLINES=['Air Peace','Arik Air','Ibom Air','Max Air','United Nigeria','ValueJet']   # same order as KIND.flight in app.js
CITY={'Abuja':(7.263,9.007),'Port Harcourt':(6.950,5.015),'Benin':(5.600,6.317),'Kano':(8.525,12.048),'Uyo':(8.093,4.873),'Enugu':(7.562,6.474),'Ilorin':(4.494,8.440),'Jos':(8.869,9.640),'Maiduguri':(13.081,11.855)}
TIMES={
 ('Air Peace','Abuja'):'06:30 10:35 11:10 14:40 18:45',('Air Peace','Port Harcourt'):'06:30 17:30',('Air Peace','Benin'):'08:00 14:00',('Air Peace','Kano'):'14:25',
 ('Arik Air','Abuja'):'06:50 13:40',('Arik Air','Port Harcourt'):'07:00 10:20',
 ('Ibom Air','Abuja'):'07:00 11:00 15:00 19:00',('Ibom Air','Port Harcourt'):'09:00',('Ibom Air','Uyo'):'07:30 11:20 15:00',
 ('Max Air','Abuja'):'09:25',('Max Air','Kano'):'07:00 17:00',('Max Air','Maiduguri'):'09:25',
 ('United Nigeria','Abuja'):'07:00 11:00 13:00 14:00 18:00',('United Nigeria','Port Harcourt'):'07:00 13:40',('United Nigeria','Ilorin'):'15:40',('United Nigeria','Enugu'):'13:40',
 ('ValueJet','Abuja'):'06:45 11:40 14:05 15:30 18:00',('ValueJet','Port Harcourt'):'07:00 10:35 14:35',('ValueJet','Benin'):'10:45',('ValueJet','Jos'):'07:30'}
N,S=(-5657,-10721),(-5625,-7993)     # ends of the domestic runway
ROLL,RADIUS,OUT=1700,4500,70000      # metres: take-off run, turn radius, where the plane leaves the map
def path(city):
  x,z=P(*CITY[city]);L=math.dist(N,S);h=math.atan2(S[0]-N[0],S[1]-N[1]);u=(math.sin(h),math.cos(h))
  p=[N,S];c=(S[0]+u[0]*3500,S[1]+u[1]*3500);p.append(c)
  turn=lambda:(math.atan2(x-c[0],z-c[1])-h+math.pi)%(2*math.pi)-math.pi
  side=1 if turn()>0 else -1
  while abs(turn())>.03:
    a=side*min(.06,abs(turn()));c=(c[0]+math.sin(h+a/2)*RADIUS*abs(a),c[1]+math.cos(h+a/2)*RADIUS*abs(a));h+=a;p.append(c)
    if len(p)>150:raise SystemExit('turn did not finish for '+city)
  d=math.dist(c,(x,z));f=min(1,OUT/d);p.append((c[0]+(x-c[0])*f,c[1]+(z-c[1])*f));return p
def knots(length):
  """distance, seconds, height: speeds up along the runway, then climbs away"""
  k=[];t=0
  for i in range(9): k+=[round(ROLL*(i/8)**2),round(45*i/8,1),0]
  t=45;d=ROLL;v=75
  while d<length:
    s=min(1000 if d<12000 else 5000,length-d);v=min(135,v+s*.004);d+=s;t+=s/v;k+=[round(d),round(t,1),round(min(5500,(d-ROLL)*.085))]
  return k
minutes=lambda q:int(q[:2])*3600+int(q[3:])*60
stops=[['Lagos Airport, domestic',-5300,-9400,3]];rows=[];order=set()
used={}
for (air,city),times in sorted(TIMES.items()):
  if city not in used: used[city]=len(stops);x,z=path(city)[-1];stops.append([city,round(x),round(z),4])
  p=path(city);q=enc(p);xs=zs=0;pts=[]
  for i in range(0,len(q),2): xs+=q[i];zs+=q[i+1];pts.append((xs,zs))
  length=sum(math.dist(a,b) for a,b in zip(pts,pts[1:]));k=knots(length)
  rows.append(dict(m='flight',v=AIRLINES.index(air),n=f'Lagos – {city}',h=city,p=q,s=[0,0,0,0,used[city],round(length),round(k[-2]),round(k[-2])],r=[['1111100','d',sorted(minutes(t) for t in times.split())]],k=k))
dump(WEB/'flights.json',[stops,rows]);print('departures',sum(len(t.split()) for t in TIMES.values()))
air=[]
for r in pq.read_table(WORK/'air.pq').to_pylist():
  g=shapely.from_wkb(r['geometry'])
  if r['class'] in('runway','taxiway') and g.geom_type=='LineString': air.append([0 if r['class']=='runway' else 1]+enc(proj(g).simplify(1.5).coords))
dump(WEB/'airport.json',sorted(air))
