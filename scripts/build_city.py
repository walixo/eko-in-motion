"""Build the ground picture, building tiles and trees. Needs about 4 GB of memory."""
import collections,os
import numpy as np,shapely,pyarrow.parquet as pq
from common import *
from rasterio.warp import reproject,Resampling
from rasterio.transform import from_bounds as fb,from_origin
from PIL import Image,ImageEnhance
T=1500
# ---- ground image, on a plain lon/lat grid so it lines up with local metres
s=np.load(WORK/'s.npz');X0,Y0,X1,Y1,R=s['b'];src=from_origin(X0,Y1,10,10);bx=(3.205,6.365,3.615,6.695);W=4096;H=round(W*(bx[3]-bx[1])*KY/((bx[2]-bx[0])*KX));dst=fb(*bx,W,H)
def wp(a):
  o=np.zeros((H,W),'f4');reproject(a.astype('f4'),o,src_transform=src,src_crs='EPSG:32631',dst_transform=dst,dst_crs='EPSG:4326',resampling=Resampling.cubic);return o
rgb=np.stack([wp(b) for b in s['t']],-1);nir=wp(s['n']);red=wp(s['r']);nd=(nir-red)/np.maximum(nir+red,1)
land=nir>1500 if np.median(nir)>1000 else nir>np.percentile(nir,40)
lo=np.percentile(rgb[land],1.5,axis=0);hi=np.percentile(rgb[land],99.3,axis=0);im=((rgb-lo)/(hi-lo)).clip(0,1)**.82
im=(((rgb-lo*.72)/(hi-lo*.72)).clip(0,1)**.8*np.array([1.0,.965,.86])).clip(0,1);print('ndvi pct',np.percentile(nd[land],[10,50,90,97]).round(2),'mean',(im[land].mean(0)*255).round())
I=Image.fromarray((im*255).astype('u1'));I.save(WEB/'ground.webp',quality=74,method=5);print('ground',W,H,os.path.getsize(WEB/'ground.webp')/1e6)
x2=lambda lon:(lon-LON)*KX;z2=lambda lat:-(lat-LAT)*KY
print('edges for GROUND in app.js',[round(v) for v in (x2(bx[0]),z2(bx[3]),x2(bx[2]),z2(bx[1]))])
def px(x,z): return ((np.asarray(x)-x2(bx[0]))/(x2(bx[2])-x2(bx[0]))*W).astype(int).clip(0,W-1),((np.asarray(z)-z2(bx[3]))/(z2(bx[1])-z2(bx[3]))*H).astype(int).clip(0,H-1)
# ---- buildings
t=pq.read_table(WORK/'bld.pq');g=shapely.from_wkb(t['geometry'].to_numpy(zero_copy_only=False));g=np.where(shapely.get_type_id(g)==6,shapely.get_geometry(g,0),g)
gh=np.load(WORK/'gh.npy');nm=[(q or {}).get('primary') or '' for q in t['names'].to_pylist()]
kn=np.array([a or (b or 0)*3.4 for a,b in zip(t['height'].to_pylist(),t['num_floors'].to_pylist())],float)
g=shapely.transform(g,lambda a:np.column_stack([(a[:,0]-LON)*KX,-(a[:,1]-LAT)*KY]));area=shapely.area(g)
ids=t['id'].to_pylist()
SKIP={'5eb01727-872f-4090-ab82-a4fe25566f7a','68afbfc3-a338-43b9-8282-6cd42bb2cddb','81b056b5-fc12-4877-bf21-6d3167f9dba5','60da10b8-c6a5-4697-8efe-f1010dcf5628'}   # modelled by hand in web/landmarks.js
kn[ids.index('2516942e-2042-45df-82ab-1dc8cd7a1ffd')]=160   # NECOM House tower; its name sits on the low block next door
h=np.where(kn>0,kn,np.where(gh>=2.5,gh,3.5)).clip(2.5,260);print('mapped',(kn>0).sum(),'google',((kn==0)&(gh>=2.5)).sum(),'default',((kn==0)&(gh<2.5)).sum())
ok=(area>14)&np.array([not n.startswith('First Bank Nigeria H') for n in nm])&np.array([q not in SKIP for q in ids]);g2=shapely.orient_polygons(shapely.simplify(g,.9)) if hasattr(shapely,'orient_polygons') else shapely.normalize(shapely.simplify(g,.9))
c=shapely.get_coordinates(shapely.centroid(g));i,j=px(c[:,0],c[:,1]);col=im[j,i];k4=(col*15).round().astype(int);hexc=k4[:,0]*256+k4[:,1]*16+k4[:,2]
vol=area*h*np.where(h>18,20,1);vol[~ok]=0;big=set(np.argsort(-vol)[:20000].tolist())
B=collections.defaultdict(list);S=collections.defaultdict(list);n=0
for q in np.nonzero(ok)[0]:
  p=np.round(shapely.get_coordinates(shapely.get_exterior_ring(g2[q]))[:-1]*2).astype(int)
  if len(p)<3:continue
  tx,tz=int(c[q,0]//T),int(c[q,1]//T);p=p-[tx*T*2,tz*T*2];d=np.diff(p,axis=0);d=d[np.any(d!=0,axis=1)]
  if len(d)<2:continue
  row=[int(round(h[q])),int(hexc[q]),*p[0].tolist(),*d.ravel().tolist()];n+=1
  (B if q in big else S)[tx,tz].append(row)
print('buildings kept',n,'big',sum(map(len,B.values())),'tiles',len(S))
dump(WEB/'buildings.json',[[tx,tz,l] for (tx,tz),l in sorted(B.items())])
# ---- trees where the image is strongly green and no building stands
rng=np.random.default_rng(1);tree=shapely.STRtree(g);N=0;F=collections.defaultdict(list)
for (tx,tz) in sorted(set(S)|set(B)):
  x=tx*T+rng.random(5200)*T;z=tz*T+rng.random(5200)*T;i,j=px(x,z);keep=(nd[j,i]>.42);x,z,v=x[keep],z[keep],nd[j,i][keep]
  if len(x):
    hit=tree.query(shapely.points(x,z),predicate='within')[0];m=np.ones(len(x),bool);m[hit]=False;x,z=x[m][:900],z[m][:900]
  N+=len(x);F[tx//4,tz//4].append([tx,tz,S.get((tx,tz),[])+[[0,*np.column_stack([np.round(x-tx*T),np.round(z-tz*T)]).astype(int).ravel().tolist()]]])
print('trees',N)
for f in WEB.glob('city_*.json'): f.unlink()
for (a,b),l in sorted(F.items()): dump(WEB/f'city_{a}_{b}.json',sorted(l,key=lambda r:r[:2]))   # files of 4 by 4 tiles
dump(WEB/'city.json',sorted([list(k) for k in set(S)|set(B)]))
