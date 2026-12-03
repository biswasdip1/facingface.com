"""Check shared text palette contrast; not a full WCAG or component audit."""
import json,re
from pathlib import Path
root=Path(__file__).resolve().parent
css=(root.parent/'client/src/components/community-design.css').read_text()
rules=[]
for match in re.finditer(r'([^{}]+)\{([^{}]*)\}',css):
    selector,body=match.groups()
    if ':root[data-ff-experience="member"]' not in selector:continue
    values=dict(re.findall(r'--ff-([\w-]+)\s*:\s*(#[0-9a-fA-F]{6})\s*;',body))
    if values:rules.append((selector,values))
def luminance(h):
    channels=[int(h[i:i+2],16)/255 for i in [1,3,5]]
    linear=[v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4 for v in channels]
    return sum(v*w for v,w in zip(linear,[.2126,.7152,.0722]))
def contrast(a,b):
    low,high=sorted([luminance(a),luminance(b)])
    return (high+.05)/(low+.05)
results={}
for theme in ['white','lightblue','beige','lightdark','darkblue']:
    palette={}
    for selector,values in rules:
        if '.theme-' not in selector or '.theme-'+theme in selector:palette.update(values)
    results[theme]={f'{fg}/{bg}':round(contrast(palette[fg],palette[bg]),2) for fg in ['brand','muted','ink'] for bg in ['card','canvas']}
out=root/'results';out.mkdir(exist_ok=True)
(out/'palette-contrast.json').write_text(json.dumps(results,indent=2)+'\n')
minimum=min(n for theme in results.values() for n in theme.values())
print(f'{sum(map(len,results.values()))} shared text/surface pairs; minimum contrast {minimum}:1')
if minimum<4.5:raise SystemExit(1)
