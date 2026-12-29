"""python scripts/fetch_rasters.py h   building heights (Google Open Buildings 2.5D Temporal)
   python scripts/fetch_rasters.py s   ground picture (Copernicus Sentinel-2)"""
from common import WORK
import json,sys,os,urllib.request,numpy as np,rasterio,concurrent.futures as cf
from rasterio.windows import from_bounds
from rasterio.warp import transform_bounds
os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR',CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif',GDAL_HTTP_MAX_RETRY='3',GDAL_HTTP_RETRY_DELAY='1')
if sys.argv[1]=='h':
  X0,Y0,X1,Y1=[round(v) for v in transform_bounds('EPSG:4326','EPSG:32631',3.327,6.407,3.483,6.623)]
  m=json.load(urllib.request.urlopen('https://storage.googleapis.com/open-buildings-temporal-data/v1/manifests/11_EPSG_32631_2023_06_30.json',timeout=60))
  T=[]
  for t in m['tilesets']:
    for s in t['sources']:
      a=s['affineTransform'];d=s['dimensions'];x=a['translateX'];y=a['translateY'];w=d['width']*.5;h=d['height']*.5
      if x<X1 and x+w>X0 and y>Y0 and y-h<Y1:T.append((s['uris'][0],x,y,w,h))
  R=2;W=(X1-X0)//R;H=(Y1-Y0)//R;out=np.zeros((H,W),'f4');pres=np.zeros((H,W),'f4')
  def job(t,k,n=6):
    u,x,y,w,h=t;ax,bx=max(x,X0),min(x+w,X1);ya,yb=min(y,Y1),max(y-h,Y0)
    st=(ya-yb)/n;hi=ya-st*k;lo=hi-st;hi=round(hi/R)*R;lo=round(lo/R)*R
    with rasterio.open('/vsicurl/https://storage.googleapis.com/open-buildings-temporal-data/v1/geotiffs/1'+u) as s:
      if k==0:print(u,s.count,s.dtypes,s.descriptions,s.nodata,s.overviews(1),s.block_shapes[0],flush=True)
      r0=int((Y1-hi)/R);c0=int((ax-X0)/R);hh=int((hi-lo)/R);ww=int((bx-ax)/R)
      if hh<1 or ww<1:return
      a=s.read(window=from_bounds(ax,lo,ax+ww*R,hi,s.transform),out_shape=(s.count,hh,ww),resampling=rasterio.enums.Resampling.average,boundless=False)
      D=[str(d) for d in s.descriptions];hi_=next((i for i,d in enumerate(D) if 'height' in d),1);pi=next((i for i,d in enumerate(D) if 'presence' in d),2)
      e=out[r0:r0+hh,c0:c0+ww];np.maximum(e,np.nan_to_num(a[hi_])[:e.shape[0],:e.shape[1]],out=e);q=pres[r0:r0+hh,c0:c0+ww];np.maximum(q,np.nan_to_num(a[pi])[:q.shape[0],:q.shape[1]],out=q)
  with cf.ThreadPoolExecutor(8) as ex: list(ex.map(lambda z:job(*z),[(t,k) for t in T for k in range(6)]))
  np.savez_compressed(WORK/'h.npz',h=out,p=pres,b=[X0,Y0,X1,Y1,R]);print(out.shape,np.percentile(out[pres>.5*pres.max()],[5,50,90,99,99.9]),out.max(),pres.max())
else:
  X0,Y0,X1,Y1=[round(v/10)*10 for v in transform_bounds('EPSG:4326','EPSG:32631',3.20,6.36,3.62,6.70)]
  b='https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/31/N/EH/2026/12/S2C_31NEH_20261220_0_L2A/'
  def rd(n):
    with rasterio.open('/vsicurl/'+b+n+'.tif') as s:print(n,s.crs,s.res,s.dtypes);return s.read(window=from_bounds(X0,Y0,X1,Y1,s.transform),out_shape=(s.count,(Y1-Y0)//10,(X1-X0)//10))
  with cf.ThreadPoolExecutor(3) as ex: t,n,r=ex.map(rd,['TCI','B08','B04'])
  np.savez_compressed(WORK/'s.npz',t=t,n=n[0],r=r[0],b=[X0,Y0,X1,Y1,10]);print(t.shape)
