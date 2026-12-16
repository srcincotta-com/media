"""Index private originals without changing the source tree."""
import zipfile, hashlib, json, re, sys, os, shutil, csv, datetime, itertools
from pathlib import Path
try:
    from PIL import Image,ImageDraw,ImageFont,ImageOps,ImageFilter
    import numpy as np
except ImportError:
    runtime=Path.home()/'.cache/codex-runtimes/codex-primary-runtime/dependencies/python/bin/python'
    if runtime.exists() and not os.environ.get('SYNC_PY'):
        os.environ['SYNC_PY']='1'
        os.execv(str(runtime),[str(runtime),*sys.argv])
    raise
out=Path(__file__).resolve().parent/'.private'
blobs=out/'objects'
blobs.mkdir(parents=True,exist_ok=True)
def natural(p):
    return [int(x) if x.isdigit() else x.lower() for x in re.split(r'(\d+)',str(p.with_suffix('')))]
def dhash(im):
    a=np.asarray(im.convert('L').resize((9,8)))
    return ''.join('1' if x else '0' for x in (a[:,1:]>a[:,:-1]).flat)
def signatures(im):
    w,h=im.size
    def sample(c):
        m=np.asarray(c.convert('L').resize((40,40)),float).flatten()
        return (m-m.mean())/(np.linalg.norm(m-m.mean())+1e-6)
    return np.array([sample(im)]+[sample(im.crop((round(x*w*k),round(y*h*k),round(w*(1-k+x*k)),round(h*(1-k+y*k))))) for k in (.05,.1,.2,.3) for x,y in itertools.product((0,.5,1),repeat=2)])
def write(name,obj):
    (out/name).write_text(json.dumps(obj,ensure_ascii=False,indent=2))
def sheet(rows,name,cols=2,width=450):
    ht=int(width*.69)+45
    page=Image.new('RGB',(cols*width,len(rows)*ht),'#151618')
    draw=ImageDraw.Draw(page)
    font=ImageFont.truetype('DejaVuSans.ttf',14) if sys.platform!='darwin' else ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial.ttf',15)
    for y,row in enumerate(rows):
        for x,a in enumerate(row):
            pic=ImageOps.contain(Image.open(blobs/a['files']['medium']),(width-10,ht-50))
            page.paste(pic,(x*width+(width-pic.width)//2,y*ht+4))
            draw.text((x*width+8,(y+1)*ht-43),f"{a['label']}   {a['w']} × {a['h']}   {round(a['size']/1024)} KB",font=font)
            draw.text((x*width+8,(y+1)*ht-23),a.get('caption','')[:34] or a['id'][:15],font=font,fill='#b4c4d8')
    page.save(out/name,quality=91)
def main(folder):
    data=out/'state.json'
    existing=data.exists()
    state=json.loads(data.read_text()) if existing else dict(version=1,assets=[],sets={'Selected':[],'Published':[]},order=[],history=[],live=[],pairs=[],selection='Selected',publishedSet='Published')
    if not folder.is_dir() or folder==out or out.is_relative_to(folder):
        raise ValueError('Choose a source directory outside the generated catalog')
    imported=[]
    sets=state['sets']
    assets={a['id']:a for a in state['assets']}
    entries=[]
    counters={}
    for path in sorted(folder.rglob('*'),key=natural):
        if path.is_symlink() or not path.is_file() or path.suffix.lower() not in {'.jpeg','.jpg','.png','.webp','.avif','.gif'}:continue
        ident=hashlib.sha256(path.read_bytes()).hexdigest()
        domain={'homes-com':'homes.com','realtor-com':'realtor.com'}.get(path.parent.name,'Local')
        counters[domain]=counters.get(domain,0)+1
        label=domain[0].upper()+str(counters[domain]).zfill(2)
        imported.append(path)
        source=dict(domain=domain,name=path.name,path=str(path.relative_to(folder)),url='',method='Local sync',label=label)
        if ident not in assets:
            with Image.open(path) as original:
                mime=original.get_format_mimetype()
                im=ImageOps.exif_transpose(original).convert('RGB')
            if im.width*im.height>50000000:raise ValueError(path)
            im.info.clear()
            files={'original':ident}
            if not (blobs/ident).exists():shutil.copyfile(path,blobs/ident)
            versions={}
            for key,width in [('thumb',240),('small',480),('medium',960),('large',1600),('full',2560)]:
                w=min(width,im.width)
                if w not in versions:
                    v=im.resize((w,round(im.height*w/im.width)),Image.Resampling.LANCZOS)
                    target=blobs/(ident+'-'+str(w))
                    v.save(target,'WEBP',quality=90 if w==im.width else 82)
                    versions[w]=target.name
                files[key]=versions[w]
            sharp=float(np.asarray(im.convert('L').filter(ImageFilter.FIND_EDGES))[2:-2,2:-2].std())
            assets[ident]=dict(id=ident,sha256=ident,label=label,sources=[],name=path.name,w=im.width,h=im.height,size=path.stat().st_size,mime=mime,hash=dhash(im),sharp=round(sharp,2),date=datetime.date.today().isoformat(),tags=[],caption='',alt='',credit='',rights='Unknown',reviewed=False,fav=False,files=files,projects=[],rotation=0,focus='50 50',crop=100)
        a=assets[ident]
        if not any(s.get('path')==source['path'] for s in a['sources']):a['sources'].append(source)
        entries.append(dict(a,label=label,source=source))
        if ident not in sets.get('Imported/'+folder.name,[]) and ident not in {x['id'] for x in state['assets']}:
            sets.setdefault('Imported/'+folder.name,[]).append(ident)
    if not imported:raise ValueError('No supported images')
    if '--pack' in sys.argv:
        if len(imported)>500 or sum(p.stat().st_size for p in imported)>125*1024**2:
            raise ValueError('Split into smaller folders or use the browser folder picker')
        with zipfile.ZipFile(out/'sync.zip','w',compression=zipfile.ZIP_STORED) as archive:
            for p in imported:archive.write(p,folder.name+'/'+str(p.relative_to(folder)))
    state['assets']=list(assets.values())
    sig=[signatures(Image.open(blobs/a['files']['thumb'])) for a in state['assets']]
    candidates=[]
    for i,j in itertools.combinations(range(len(sig)),2):
        l,r=state['assets'][i],state['assets'][j]
        score=max((sig[i]@sig[j][0]).max(),(sig[j]@sig[i][0]).max())
        candidates.append((round(float(score),4),l['label'],r['label']))
    print(counters,len(assets),sorted(candidates,reverse=True)[:12])
    print('exact',[[s['label'] for s in a['sources']] for a in assets.values() if len(a['sources'])>1])
    write('inventory.json',entries)
    write('matches.json',sorted(candidates,reverse=True)[:30])
    write('state.json',state)
    sheet([entries[i:i+5] for i in range(0,len(entries),5)],'contact.jpg',5,285)
    lookup={x['label']:x for x in entries}
    rows=[[lookup[l],lookup[r]] for _,l,r in sorted(candidates,reverse=True)[:5] if l in lookup and r in lookup]
    if rows:sheet(rows,'compare.jpg',2,415)
if __name__=='__main__':main(Path(sys.argv[1]).resolve())
