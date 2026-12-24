"""Merge project metadata. Never delete a saved conversation on an incomplete listing."""
import json, os,sys
from uuid import uuid4
from portfolio import inventory,validate_cloud,load,HOME
from replies import clean

def merged(old,rows,scope):
    known={r[0]:r for r in validate_cloud(old,scope)}
    for key,title,at,pid in validate_cloud(rows,scope):
        if key in known and known[key][3]!=pid:raise ValueError('Изменена привязка')
        known[key]=[key,clean(title),at,pid]
    return list(known.values())

if __name__=='__main__':
    os.umask(0o077)
    HOME.mkdir(mode=0o700,parents=True,exist_ok=True)
    new=json.load(sys.stdin)
    old=load('cloud-index.json')
    result=merged(old,new,inventory())
    if result!=old:
        tmp=HOME/(str(uuid4())+'.tmp')
        tmp.write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
        tmp.replace(HOME/'cloud-index.json')
    print(json.dumps(dict(total=len(result),added=len(result)-len(old),changed=result!=old)))
