async function refresh(tools,scope){
 if(!Array.isArray(scope)||!scope.length)throw Error('Select projects');
 const rows=[];
 for(const projectId of scope){
  const visited=new Set();
  let cursor;
  do{
   if(visited.has(cursor))throw Error('Repeated page');
   visited.add(cursor);
   const r=await tools.mcp__codex_app__list_threads({mode:'history',source:'chatgpt',projectId,limit:50,...(cursor?{cursor}:{})});
   if(r.isError)throw Error('Cannot verify ChatGPT list');
   const page=JSON.parse(r.content[0].text);
   for(const x of page.threads){
    if(x.projectId && x.projectId!==projectId)throw Error('Project mismatch');
    rows.push([x.id,x.title||'',x.updatedAt||x.createdAt,projectId]);
   }
   cursor=page.nextCursor;
  }while(cursor);
 }
 const data=JSON.stringify(rows);
 const result=await tools.exec_command({cmd:"python3 -B cloud_index.py <<'CLOUD_INDEX'\n"+data+"\nCLOUD_INDEX",max_output_tokens:180});
 if(result.exit_code!==0)throw Error('Index update failed');
 return JSON.parse(result.output);
}
