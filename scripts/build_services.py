"""Build the timetable files.

  python scripts/build_services.py          trains only, into web/ (this is what the repository ships)
  python scripts/build_services.py --all    also danfos and ferries, into web/local/ (never commit these)
"""
import sys,sqlite3,re,math,csv,io,zipfile,heapq,collections
import pyarrow.parquet as pq,shapely
from shapely.geometry import LineString
from common import *
ALL='--all' in sys.argv[1:]
sec=lambda t:int(sum(float(a)*b for a,b in zip(t.split(':'),(3600,60,1))))
# ---- stops
stops=[];by=collections.defaultdict(list)
def stop(name,x,z,kind):
  name=re.sub(r'\s+',' ',name).strip()
  for i in by[name,kind]:
    if math.hypot(stops[i][1]-x,stops[i][2]-z)<350:return i
  stops.append([name,round(x),round(z),kind]);by[name,kind].append(len(stops)-1);return len(stops)-1
services=[]
def service(mode,sub,name,head,pts,prof,runs,extra=None):
  # prof: [stop,dist,arr,dep]; runs: [daymask, 'f',[start,end,headway..]] or [daymask,'d',[deps]]
  services.append(dict(m=mode,v=sub,n=name,h=head,p=enc(pts),s=[v for q in prof for v in q],r=runs,**(extra or {})))
def danfos_and_ferries():
  # ---- danfo
  c=sqlite3.connect((WORK/'Lagos_GeoPackage_V2.gpkg').as_uri()+'?mode=ro',uri=True)
  def geom(b):
    env=(b[3]>>1)&7;return shapely.from_wkb(b[8+[0,32,48,48,64][env]:])
  pt={r[0]:r[1:] for t in('Transit Points - Non Matching','Transit Points - Matching','Transit Points') for r in c.execute(f'select "Stop ID","Stop Name","Stop Long","Stop Lat" from "{t}"')}
  st=collections.defaultdict(list)
  for t,a,d,s,q,sd in c.execute('select "Trip ID","Arrival Time","Departure Time","Stop ID","Stop Sequence","Shape Distance Traveled" from "Transit Stop Times"'): st[t].append((q,s,sec(a),sec(d),float(sd or 0)))
  fare=collections.defaultdict(list)
  for r,f in c.execute('select route_id,fare_experienced from "Transit fees"'):
    try:fare[r].append(int(float(f)))
    except:pass
  grp={}
  for g,rid,name,tid,days,dr,veh,*per in c.execute('select geom,"Route ID","Route Long Name","Trip ID","Operating Days","Trip Direction","Trip Vehicle Type Ridden",'+','.join(f'"Start Time {i}","End Time {i}","Headway Secs {i}"' for i in range(1,6))+' from "Transit Trips"'):
    m=re.search(r' \((\d)\)$',name);base=re.sub(r' \(\d\)$','',name);k=int(m[1]) if m else 0
    e=grp.setdefault((base,dr),{});e.setdefault(k,{'g':g,'rid':rid,'veh':veh,'t':{}})['t'][days]=(tid,per)
  bad=collections.Counter()
  V={'Danfo (yellow)':0,'Danfo (other colours)':1,'Korope (yellow)':2,'Korope (other colours)':3,'LT Bus':4,'Large bus':5,'Molue':6}
  for (base,dr),e in grp.items():
    r=e[min(e)];g=proj(geom(r['g']))
    pts=[p for l in getattr(g,'geoms',[g]) for p in l.coords];L=LineString([p[:2] for p in pts])
    tid=next(iter(r['t'].values()))[0];S=sorted(st[tid])
    if len(S)<2: bad['stops']+=1;continue
    t0=S[0][3];dur=S[-1][2]-t0
    if dur<=0 or L.length<200: bad['dur']+=1;continue
    v=L.length/dur*3.6
    if v>85 or v<2: bad['speed']+=1;continue
    mx=S[-1][4] or 1;prof=[];last=(-1,-1)
    for q,s,a,d,sd in S:
      n,x,y=pt.get(s,(None,0,0))
      if not n: continue
      x,z=P(float(x),float(y));i=stop(n,x,z,0);dd=sd/mx*L.length;a=max(a-t0,last[1]);d=max(d-t0,a)
      if dd<last[0]:continue
      prof.append([i,round(dd),a,d]);last=(dd,d)
    if len(prof)<2: bad['prof']+=1;continue
    prof[0][1]=0;prof[-1][1]=round(L.length)
    runs=[]
    for days,(tid,per) in r['t'].items():
      f=[]
      for i in range(5):
        a,b,h=per[3*i:3*i+3]
        if a!='-' and float(h)>0:f+=[sec(a),sec(b),int(float(h))]
      runs.append([''.join('0' if ch=='-' else '1' for ch in days),'f',f])
    S2=list(L.simplify(6).coords);fs=sorted(fare[r['rid']])
    a,_,b=base.partition(' - ')
    service('danfo',V[r['veh']],base,stops[prof[-1][0]][0],S2,prof,runs,{'f':fs[len(fs)//2]} if fs else None)
  print('danfo',len(services),bad)
  # ---- ferries
  z=zipfile.ZipFile(WORK/'ferries.zip');R=lambda n:list(csv.DictReader(io.TextIOWrapper(z.open(n),'utf-8-sig')))
  fs={r['stop_id']:r for r in R('stops.txt')};rt={r['route_id']:r for r in R('routes.txt')}
  sh=collections.defaultdict(list)
  for r in R('shapes.txt'): sh[r['shape_id']].append((int(r['shape_pt_sequence']),*P(float(r['shape_pt_lon']),float(r['shape_pt_lat']))))
  cal={r['service_id']:''.join(r[d] for d in('monday','tuesday','wednesday','thursday','friday','saturday','sunday')) for r in R('calendar.txt')}
  ft=collections.defaultdict(list);fq=collections.defaultdict(list)
  for r in R('stop_times.txt'): ft[r['trip_id']].append((int(r['stop_sequence']),r['stop_id'],sec(r['arrival_time']),sec(r['departure_time'])))
  for r in R('frequencies.txt'): fq[r['trip_id']].append((sec(r['start_time']),sec(r['end_time']),int(r['headway_secs'])))
  fg={};nf=collections.Counter()
  for t in R('trips.txt'):
    S=sorted(ft[t['trip_id']]);A=sorted(sh.get(t['shape_id'],[]))
    if len(S)<2: nf['stops']+=1;continue
    q=[P(float(fs[s[1]]['stop_lon']),float(fs[s[1]]['stop_lat'])) for s in S]
    pts=[p[1:] for p in A] or q
    if len(pts)<2:pts=q
    L=LineString(pts)
    if L.project(shapely.Point(q[0]))>L.project(shapely.Point(q[-1])): pts=pts[::-1];L=LineString(pts)
    dur=S[-1][2]-S[0][3]
    if dur<=0 or L.length<50: nf['dur']+=1;continue
    if L.length/dur*3.6>90: nf['fast']+=1
    prof=[];last=0
    for (sq,sid,a,d),xy in zip(S,q):
      last=max(last,L.project(shapely.Point(xy)));prof.append([stop(fs[sid]['stop_name'],*xy,1),round(last),a-S[0][3],d-S[0][3]])
    prof[0][1]=0;prof[-1][1]=round(L.length)
    key=(t['route_id'],t['direction_id'],tuple(map(tuple,prof)))
    if key not in fg: fg[key]=(rt[t['route_id']]['route_long_name'],t['trip_headsign'],pts,prof,[])
    fg[key][4].append([cal[t['service_id']],'f',[v for x in sorted(fq[t['trip_id']] or [(S[0][3],S[0][3]+1,3600)]) for v in x]])
  for n,h,pts,prof,runs in fg.values():
    service('ferry',1 if 'LagFerry' in n else 0,re.sub(r' \((Formal|Informal|LagFerry)[^)]*\)$','',n),h,pts,prof,runs)
  print('ferry',len(fg),nf)
if ALL: danfos_and_ferries()
# ---- rail
seg=pq.read_table(WORK/'seg.pq').to_pylist()
def graph(rows):
  G=collections.defaultdict(list)
  for r in rows:
    q=[tuple(round(v,1) for v in p) for p in proj(shapely.from_wkb(r['geometry'])).coords]
    for a,b in zip(q,q[1:]):
      d=math.dist(a,b);G[a].append((b,d));G[b].append((a,d))
  C=collections.defaultdict(list)
  for k in list(G): C[int(k[0]//40),int(k[1]//40)].append(k)
  for (i,j),l in list(C.items()):
    for k in l:
      for u in(-1,0,1):
        for w in(-1,0,1):
          for q in C.get((i+u,j+w),[]):
            d=math.dist(k,q)
            if 0<d<40: G[k].append((q,d*1.5+8))
  return G
def path(G,a,b):
  D={a:0};pr={};h=[(0,a)]
  while h:
    d,u=heapq.heappop(h)
    if u==b:break
    if d>D[u]:continue
    for v,w in G[u]:
      if d+w<D.get(v,1e18):D[v]=d+w;pr[v]=u;heapq.heappush(h,(d+w,v))
  else: return None
  o=[b]
  while o[-1]!=a:o.append(pr[o[-1]])
  return o[::-1]
SL=list(csv.DictReader(open(WORK/'stations.csv')));SP={r['stop_id']:P(float(r['stop_lon']),float(r['stop_lat'])) for r in SL}
def cells(f,start):
  s=open(f,errors='replace').read();out=[]
  for row in re.findall(r'<tr.*?</tr>',s,re.S):
    v=[re.sub(r'<[^>]+>|\s+',' ',x).strip() for x in re.findall(r'<t[dh].*?</t[dh]>',row,re.S)];out.append(v)
  return out
B=['Marina','National Theatre','Iganmu','Alaba','Mile 2'];Rr=['Oyingbo','Yaba','Mushin','Oshodi','Ikeja','Agege','Iju','Agbado']
blue=[r[:8] for r in cells(WORK/'blue.html',0) if len(r)>=8 and re.match(r'\d\d:\d\d:\d\d',r[0])]
n=len(blue)//2;BT=(blue[:n],blue[n:]);print('blue rows',len(blue))
def s12(t):
  m=re.match(r'(\d+):(\d+) (AM|PM)',t);return (int(m[1])%12+12*(m[3]=='PM'))*3600+int(m[2])*60
red=[r for r in cells(WORK/'red.html',0) if len(r)==9 and 'Mon-Fri' in r[0]];print('red rows',len(red))
for line,names,rows in(('Blue Line',B,[r for r in seg if r['subtype']=='rail' and nm(r)=='LRMT Blue Line']),('Red Line',Rr,[r for r in seg if r['subtype']=='rail' and r['class'] in('standard_gauge','unknown') and nm(r)!='LRMT Blue Line'])):
  G=graph(rows);near=[min(G,key=lambda k:math.dist(k,SP[n])) for n in names]
  print(line,[round(math.dist(a,SP[n])) for a,n in zip(near,names)])
  full=[]
  for a,b in zip(near,near[1:]):
    q=path(G,a,b);print('  leg',q and round(LineString(q).length),round(math.dist(a,b)));full+= (q or [a,b])[(1 if full else 0):]
  L=LineString(full);ds=[L.project(shapely.Point(p)) for p in near]
  for rev in(0,1):
    nn=names[::-1] if rev else names;dd=[L.length-d for d in ds][::-1] if rev else ds;pp=full[::-1] if rev else full
    if line=='Blue Line':
      T=BT[rev];r=[sec(x) for x in T[0]];ar=[0]+r[1::2];de=r[0::2]+[r[-1]];t0=r[0];ar[0]=t0
      prof=[[t-t0 for t in q] for q in zip(ar,de)];deps=[sec(x[0]) for x in T];mask='1111110'
    else:
      T=[r for r in red if r[0].startswith('Agbado' if rev else 'Oyingbo')];r=[s12(x) for x in T[0][1:]];t0=r[0]
      prof=[[max(0,t-t0-(30 if 0<i<7 else 0)),t-t0] for i,t in enumerate(r)];deps=[s12(x[1]) for x in T];mask='1111100'
    service('train',0 if line[0]=='B' else 1,line,nn[-1],list(LineString(pp).simplify(1.5).coords),[[stop(n,*(pp[0] if 0 else L.interpolate(ds[names.index(n)]).coords[0]),2),round(d),*t] for n,d,t in zip(nn,dd,prof)],[[mask,'d',deps]])
out=WEB/'local' if ALL else WEB
dump(out/'services.json',services);dump(out/'stops.json',stops)
if ALL: (out/'ready.json').write_text('true\n')
