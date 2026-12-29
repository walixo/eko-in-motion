"""Build web/flights.json and web/airport.json.

Domestic departures are typed in from a Lagos Traffic Radio post for Monday 28 September 2026.
International times are typed in from public schedule and flight status pages, see DATA.md.
Domestic arrivals are ESTIMATED: each plane flies out, waits 45 minutes and comes back.
The paths are invented: planes land and take off towards the south, then turn.
python scripts/build_flights.py fetch   first downloads the runway and taxiway map
"""
import sys,math
import pyarrow.parquet as pq,shapely
from common import *
if 'fetch' in sys.argv:
  import pyarrow.dataset as ds,pyarrow.fs as fs,pyarrow.compute as pc
  F=lambda k:pc.field('bbox',k)
  t=ds.dataset(f'overturemaps-us-west-2/release/{RELEASE}/theme=base/type=infrastructure/',filesystem=fs.S3FileSystem(anonymous=True,region='us-west-2'),format='parquet').to_table(columns=['subtype','class','names','geometry'],filter=(F('xmin')<3.36)&(F('xmax')>3.28)&(F('ymin')<6.62)&(F('ymax')>6.54))
  WORK.mkdir(exist_ok=True);pq.write_table(t,WORK/'air.pq')
AIRLINES=['Air Peace','Arik Air','Ibom Air','Max Air','United Nigeria','ValueJet','British Airways','Virgin Atlantic','Emirates','Qatar Airways','Air France','KLM','Lufthansa','Delta','United','Turkish Airlines','Ethiopian','Kenya Airways','RwandAir','South African','EgyptAir','Royal Air Maroc']   # same order as KIND.flight in app.js
CITY={'Abuja':(7.263,9.007),'Port Harcourt':(6.950,5.015),'Benin':(5.600,6.317),'Kano':(8.525,12.048),'Uyo':(8.093,4.873),'Enugu':(7.562,6.474),'Ilorin':(4.494,8.440),'Jos':(8.869,9.640),'Maiduguri':(13.081,11.855)}
TIMES={
 ('Air Peace','Abuja'):'06:30 10:35 11:10 14:40 18:45',('Air Peace','Port Harcourt'):'06:30 17:30',('Air Peace','Benin'):'08:00 14:00',('Air Peace','Kano'):'14:25',
 ('Arik Air','Abuja'):'06:50 13:40',('Arik Air','Port Harcourt'):'07:00 10:20',
 ('Ibom Air','Abuja'):'07:00 11:00 15:00 19:00',('Ibom Air','Port Harcourt'):'09:00',('Ibom Air','Uyo'):'07:30 11:20 15:00',
 ('Max Air','Abuja'):'09:25',('Max Air','Kano'):'07:00 17:00',('Max Air','Maiduguri'):'09:25',
 ('United Nigeria','Abuja'):'07:00 11:00 13:00 14:00 18:00',('United Nigeria','Port Harcourt'):'07:00 13:40',('United Nigeria','Ilorin'):'15:40',('United Nigeria','Enugu'):'13:40',
 ('ValueJet','Abuja'):'06:45 11:40 14:05 15:30 18:00',('ValueJet','Port Harcourt'):'07:00 10:35 14:35',('ValueJet','Benin'):'10:45',('ValueJet','Jos'):'07:30'}
ABROAD={'London Heathrow':(-.45,51.47),'London Gatwick':(-.19,51.15),'Dubai':(55.36,25.25),'Doha':(51.61,25.27),'Paris':(2.55,49.01),'Amsterdam':(4.76,52.31),'Frankfurt':(8.57,50.03),'Atlanta':(-84.43,33.64),'Washington':(-77.46,38.95),'Istanbul':(28.73,41.26),'Addis Ababa':(38.80,8.98),'Nairobi':(36.93,-1.32),'Kigali':(30.14,-1.97),'Johannesburg':(28.24,-26.14),'Cairo':(31.41,30.12),'Casablanca':(-7.59,33.37)}
# airline, city, days (Monday first), arrives in Lagos, leaves Lagos. '' = no time found
INTL=[
 ('British Airways','London Heathrow','1111111','17:50','23:10'),('Virgin Atlantic','London Heathrow','1111111','06:20','09:30'),('Air Peace','London Gatwick','1111111','17:50','23:40'),
 ('Emirates','Dubai','1111111','16:20','18:05'),('Qatar Airways','Doha','1111111','07:25','09:15'),('Air France','Paris','1111111','21:40','23:55'),('KLM','Amsterdam','1010100','21:00','23:05'),
 ('Lufthansa','Frankfurt','1111111','17:30',''),('Delta','Atlanta','1111111','09:00',''),('United','Washington','1010111','10:40','23:50'),('Turkish Airlines','Istanbul','1111111','20:25','22:10'),
 ('Ethiopian','Addis Ababa','1111111','12:25','06:35 13:40'),('Kenya Airways','Nairobi','1111111','11:30','12:25'),('RwandAir','Kigali','1111111','13:15',''),('South African','Johannesburg','1111111','20:30',''),
 ('EgyptAir','Cairo','1111111','13:00','14:45'),('Royal Air Maroc','Casablanca','1111111','05:50','06:50')]
RUNWAY=[((-5657,-10721),(-5625,-7993)),((-7399,-9704),(-7348,-5813))]     # north and south ends: domestic, international
ROLL,RADIUS,OUT,GAP=1700,4500,70000,120      # metres: take-off run, turn radius, where planes leave the map. GAP: seconds between planes on a runway
def target(city):
  if city in CITY: return P(*CITY[city])
  a,b=map(math.radians,(3.32,6.58));c,d=map(math.radians,ABROAD[city])        # first direction of the shortest route
  h=math.atan2(math.sin(c-a)*math.cos(d),math.cos(b)*math.sin(d)-math.sin(b)*math.cos(d)*math.cos(c-a));return math.sin(h)*1e6,-math.cos(h)*1e6
def path(A,B,straight,city):
  """from A along the runway to B, straight on, then a turn towards the city"""
  x,z=target(city);h=math.atan2(B[0]-A[0],B[1]-A[1]);u=(math.sin(h),math.cos(h))
  c=(B[0]+u[0]*straight,B[1]+u[1]*straight);p=[A,B,c]
  turn=lambda:(math.atan2(x-c[0],z-c[1])-h+math.pi)%(2*math.pi)-math.pi
  side=1 if turn()>0 else -1
  while abs(turn())>.03:
    a=side*min(.06,abs(turn()));c=(c[0]+math.sin(h+a/2)*RADIUS*abs(a),c[1]+math.cos(h+a/2)*RADIUS*abs(a));h+=a;p.append(c)
    if len(p)>150:raise SystemExit('turn did not finish for '+city)
  d=math.dist(c,(x,z));f=min(1,OUT/d);p.append((c[0]+(x-c[0])*f,c[1]+(z-c[1])*f));return p
def knots(length,slope,top):
  """distance, seconds, height: speeds up along the runway, then climbs away"""
  k=[]
  for i in range(9): k.append((ROLL*(i/8)**2,45*i/8,0))
  t=45;d=ROLL;v=75
  while d<length:
    s=min(1000 if d<12000 else 5000,length-d);v=min(135,v+s*.004);d+=s;t+=s/v;k.append((d,t,min(top,(d-ROLL)*slope)))
  return k
flat=lambda k:[q for d,t,h in k for q in(round(d),round(t,1),round(h))]
sec=lambda q:int(q[:2])*3600+int(q[3:])*60
def back(air,city,t):
  """estimated landing time of the plane that left at t"""
  km=math.dist(P(3.32,6.58),target(city))/1000;return round((t+2*(km/650*3600+1200)+2700)/300)*300
trips=[]     # airline, city, days, arriving, listed time, estimated, runway
for (a,c),times in TIMES.items():
  for q in times.split(): trips+=[(a,c,'1111100',0,sec(q),0,0),(a,c,'1111100',1,back(a,c,sec(q)),1,0)]
for a,c,days,come,go in INTL: trips+=[(a,c,days,1,sec(q),0,1) for q in come.split()]+[(a,c,days,0,sec(q),0,1) for q in go.split()]
free=[0,0];slots={}
for a,c,days,arr,t,est,rw in sorted(trips,key=lambda q:(q[4],-q[3],q)):       # several planes share a listed time, so they queue
  free[rw]=max(free[rw]+GAP,t);slots.setdefault((a,c,days,arr,est,rw),[]).append((free[rw],t))
stops=[['Lagos Airport, domestic',-5300,-9400,3],['Lagos Airport, international',-6400,-8750,3]];rows=[]
for (a,c,days,arr,est,rw),T in sorted(slots.items()):
  N,S=RUNWAY[rw]
  if arr:                          # a landing is a take-off the other way, played backwards
    L=math.dist(N,S);end=tuple(N[i]+(S[i]-N[i])*(ROLL+300)/L for i in(0,1));p=path(end,N,9000,c)[::-1]
  else: p=path(N,S,3500,c)
  q=enc(p);x=z=0;pts=[]
  for i in range(0,len(q),2): x+=q[i];z+=q[i+1];pts.append((x,z))
  length=sum(math.dist(*g) for g in zip(pts,pts[1:]));k=knots(length,.052 if arr else .085,3000 if arr else 5500);dur=math.ceil(k[-1][1])
  if arr:k=[(length-d,dur-t,h) for d,t,h in k[::-1]]
  far=len(stops);stops.append([c,*map(round,p[0 if arr else -1]),4])
  # y: pairs of start time and listed time
  r=dict(m='flight',v=AIRLINES.index(a),n=f'{c} – Lagos' if arr else f'Lagos – {c}',h=c,p=q,s=[far if arr else rw,0,0,0,rw if arr else far,round(length),dur,dur],k=flat(k))
  T=[(g+45-dur if arr else g,t) for g,t in T]     # g is touchdown for a landing
  r['r']=[[days,'d',[g for g,_ in T]]];r['y']=[w for g in T for w in g]
  if arr:r['a']=1
  if est:r['e']=1
  rows.append(r)
dump(WEB/'flights.json',[stops,rows])
for n,f in(('domestic departures',lambda q:not q[6] and not q[3]),('domestic arrivals, estimated',lambda q:q[5]),('international departures',lambda q:q[6] and not q[3]),('international arrivals',lambda q:q[6] and q[3])): print(sum(map(bool,map(f,trips))),n)
print('longest wait for a runway',max(g-t for (*_,),T in slots.items() for g,t in T),'seconds')
air=[]
for r in pq.read_table(WORK/'air.pq').to_pylist():
  g=shapely.from_wkb(r['geometry'])
  if r['class'] in('runway','taxiway') and g.geom_type=='LineString': air.append([0 if r['class']=='runway' else 1]+enc(proj(g).simplify(1.5).coords))
dump(WEB/'airport.json',sorted(air))
