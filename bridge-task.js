// Host: Codex functions.exec. The host verifies this file and relay.py before execution.
// No model-visible message contents. Only user-confirmed requests for exact project IDs.
async function transfer(tools,projectId,chatIds,allowSend=false){
  if(!projectId||!Array.isArray(chatIds)||!chatIds.length)throw Error('Select chats');
  const ids=new Set(chatIds);
  const status={checked:0,loaded:0,sent:0,failed:0,pending:0};
  const parsed=r=>{
    if(r.isError)throw Error('connector');
    try{return JSON.parse(r.content[0].text)}catch{throw Error('response')}
  };
  const p=await tools.exec_command({cmd:"python3 -IB relay.py",tty:true,yield_time_ms:600,
    sandbox_permissions:'require_escalated',justification:'Обмен с локальной картой через закрытый сокет для выбранных веток ChatGPT.'});
  if(!p.session_id||p.output.trim()!=='READY'){
    if(p.session_id)await tools.write_stdin({session_id:p.session_id,chars:'END\n'});
    if(p.output.trim()==='OFFLINE')return {offline:true};
    throw Error('local connection');
  }
  async function rpc(d){
    let payload=JSON.stringify(d);
    while(payload.length>1150){
      let n=1100;
      if(/[\uD800-\uDBFF]/.test(payload[n-1]))n--;
      const chunk=await tools.write_stdin({session_id:p.session_id,chars:payload.slice(0,n),yield_time_ms:100});
      if(chunk.output||!chunk.session_id)throw Error('transport');
      payload=payload.slice(n);
    }
    const r=await tools.write_stdin({session_id:p.session_id,chars:payload+'\n',yield_time_ms:500,max_output_tokens:18000});
    let x;try{x=JSON.parse(r.output)}catch{throw Error('local response')}
    if(!x.ok)throw Error('local state');
    return x.data;
  }
  function extract(t){
    const turn=t.turns?.[0];
    if(!turn||!turn.id)throw Error('empty');
    const a=turn.items.filter(i=>i.type==='agentMessage').at(-1);
    const user=turn.items.find(i=>i.type==='userMessage');
    const input=(user?.content||[]).filter(i=>i.type==='text').map(i=>i.text).join('\n');
    return {turn:turn.id,started:turn.startedAt,at:turn.completedAt,status:turn.status,
      prompt:input.slice(0,4100),text:turn.status==='completed'?(a?.text||''):'',truncated:!!a?.truncated};
  }
  async function read(key){
    const t=parsed(await tools.mcp__codex_app__read_thread({threadId:key,includeOutputs:false,turnLimit:1,maxOutputCharsPerItem:20000}));
    if(t.thread.id!==key||t.thread.kind!=='chatgpt')throw Error('wrong thread');
    const response=extract(t);
    if(response.status==='completed'&&!response.text){
      const page=parsed(await tools.mcp__codex_app__read_thread({threadId:key,includeOutputs:false,turnLimit:5,maxOutputCharsPerItem:20000}));
      if(page.thread.id!==key||page.turns[0].id!==response.turn)throw Error('changed');
      for(const row of page.turns.slice(1)){
        const prev=extract({turns:[row]});
        if(prev.text){
          response.text=prev.text;response.previous=true;
          response.at=prev.at;response.truncated=prev.truncated;break;
        }
      }
    }
    return response;
  }
  try{
    const versions={};let cursor;
    do{
      const l=parsed(await tools.mcp__codex_app__list_threads({mode:'history',source:'chatgpt',projectId,limit:50,cursor}));
      for(const c of l.threads){
        if(ids.has(c.id)&&c.projectId===projectId&&c.kind==='chatgpt'&&!c.archived&&!c.hidden)versions[c.id]=c.updatedAt;
      }
      cursor=l.nextCursor||undefined;
    }while(cursor);
    status.checked=Object.keys(versions).length;
    const jobs=await rpc({op:'sync',versions});
    for(const j of jobs){
      const {key,request,version}=j;
      if(!ids.has(key)||!(key in versions)||versions[key]!==version)throw Error('forbidden');
      try{
        const reply=await read(key);
        if(!j.state)delete reply.prompt;
        await rpc({op:'record',key,version,reply});
        status.loaded++;
        if(j.state!=='waiting'||!allowSend)continue;
        if(!request||!reply.turn||!['completed','interrupted','failed'].includes(reply.status))continue;
        const q=await rpc({op:'claim',key,request,turn:reply.turn});
        if(!q)continue;
        if(q.key!==key||q.request!==request||!q.text?.trim()||q.text.length>4000)throw Error('confirmation');
        let state='unknown';
        try{
          const r=await tools.mcp__codex_app__send_message_to_thread({threadId:key,prompt:q.text});
          if(!r.isError){state='sent';status.sent++}
        }catch{}
        await rpc({op:'result',key,request,state});
        if(state==='unknown'){status.failed++;continue}
        for(const delay of [2500,5500,10000,18000]){
          await new Promise(resolve=>setTimeout(resolve,delay));
          const newer=await read(key);
          if(newer.turn===reply.turn)continue;
          await rpc({op:'record',key,version,reply:newer});
          if(['completed','failed','interrupted'].includes(newer.status))break;
        }
       }catch(err){
        status.failed++;
        status.reason=['local state','local response','connector','response','wrong thread','empty','changed','transport'].includes(err.message)?err.message:'unavailable';
      }
    }
    return status;
  }finally{
    await tools.write_stdin({session_id:p.session_id,chars:'END\n',yield_time_ms:500});
  }
}
