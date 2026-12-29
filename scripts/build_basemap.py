"""Build web/water.json and web/roads.json from Overture Maps."""
import pyarrow.parquet as pq,shapely
from shapely.geometry import Polygon,box
from shapely.ops import unary_union,linemerge
from common import *
# ---- base map
W=box(2.3,5.95,4.5,7.2);wat=[]
for r in pq.read_table(WORK/'water.pq').to_pylist():
  g=shapely.from_wkb(r['geometry'])
  if 'Polygon' not in g.geom_type or r['class'] in('swimming_pool','wastewater'):continue
  g=proj(shapely.make_valid(g).intersection(W))
  if g.area>8000:wat.append(g.buffer(0))
wat=unary_union(wat).simplify(12)
dump(WEB/'water.json',[[enc(p.exterior.coords[:-1])]+[enc(i.coords[:-1]) for i in p.interiors if Polygon(i).area>2500] for p in wat.geoms if p.area>8000])
seg=pq.read_table(WORK/'seg.pq').to_pylist()
cls={'motorway':0,'trunk':1,'primary':2,'secondary':3,'tertiary':4};rd=[]
for k,i in cls.items():
  g=linemerge([proj(shapely.from_wkb(r['geometry'])) for r in seg if r['class']==k])
  for l in getattr(g,'geoms',[g]):
    if l.length>(60 if i<4 else 150): rd.append([i]+enc(l.simplify(5 if i<3 else 8).coords))
dump(WEB/'roads.json',rd)
