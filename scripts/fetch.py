"""Download source data into work/.

  python scripts/fetch.py map        Overture Maps extracts (water, roads and rail, buildings)
  python scripts/fetch.py trains     LAMATA timetable pages and station positions
  python scripts/fetch.py surveys    danfo survey (67 MB) and ferry feed: personal use only, see DATA.md
"""
import sys,shutil,urllib.request,zipfile
from common import WORK
RELEASE='2026-12-16.0'      # Overture keeps only recent releases; see docs.overturemaps.org for the current one
WIDE=(2.95,6.33,3.85,6.75);INNER=(3.33,6.41,3.48,6.62)
def get(url,name):
  q=urllib.request.Request(url,headers={'User-Agent':'Mozilla/5.0 (eko-in-motion data script)'})
  with urllib.request.urlopen(q,timeout=120) as r,open(WORK/name,'wb') as f: shutil.copyfileobj(r,f)
  print(name,round((WORK/name).stat().st_size/1e6,2),'MB')
def overture(theme,typ,cols,name,b):
  import pyarrow.dataset as ds,pyarrow.fs as fs,pyarrow.compute as pc,pyarrow.parquet as pq
  d=ds.dataset(f'overturemaps-us-west-2/release/{RELEASE}/theme={theme}/type={typ}/',filesystem=fs.S3FileSystem(anonymous=True,region='us-west-2'),format='parquet')
  F=lambda k:pc.field('bbox',k);t=d.to_table(columns=cols.split(','),filter=(F('xmin')<b[2])&(F('xmax')>b[0])&(F('ymin')<b[3])&(F('ymax')>b[1]))
  pq.write_table(t,WORK/name);print(name,t.num_rows,'rows')
WORK.mkdir(exist_ok=True);what=sys.argv[1:]
if not what: sys.exit(__doc__)
if 'map' in what:
  overture('base','water','id,subtype,class,names,geometry','water.pq',WIDE)
  overture('transportation','segment','id,subtype,class,names,geometry','seg.pq',WIDE)
  overture('buildings','building','id,height,num_floors,names,class,geometry','bld.pq',INNER)
if 'trains' in what:
  get('https://www.lamata-ng.com/our-schedule/','blue.html');get('https://www.lamata-ng.com/our-schedule/red-line/','red.html')
  get('https://raw.githubusercontent.com/lagos-transit/lagos-gtfs/main/gtfs/stops.txt','stations.csv')
if 'surveys' in what:
  get('https://storage.googleapis.com/storage/v1/b/mdb-latest/o/ng-lagos-state-waterways-gtfs-3144.zip?alt=media','ferries.zip')
  get('https://reproducibility.worldbank.org/catalog/326/download/992/RR_NGA_2025_298.zip','package.zip')
  with zipfile.ZipFile(WORK/'package.zip') as z:
    n=next(n for n in z.namelist() if n.endswith('/Lagos_GeoPackage_V2.gpkg'))
    with z.open(n) as a,open(WORK/'Lagos_GeoPackage_V2.gpkg','wb') as f: shutil.copyfileobj(a,f)
  (WORK/'package.zip').unlink();print('danfo survey ready')
