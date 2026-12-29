/* Retirement calculator cloud sync. Only the public publishable key is embedded. */
(() => {
  'use strict';
  const URL='https://dddexhvfznujswnptmha.supabase.co';
  const KEY='sb_publishable_uupAyjhotytiMUNNczobaw_PpRtsOx6';
  const SESSION='retirement-cloud-session-v1';
  const RECOVERY='https://damaari-arch.github.io/wod-trainer/';
  const $=id=>document.getElementById(id);
  const numeric=['current','start','end','roth','rr','ra','rt','non','nr','na','nt','tax'];
  let session=null,revision=null,ready=false,busy=false,dirty=false,conflict=false,timer=null,refreshPromise=null,remember=false;
  let lastSaved=null,notice='Local mode � sign in to sync';
  const stateEq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  function stored(storage){try{return JSON.parse(storage.getItem(SESSION))}catch{return null}}
  function clearStored(){for(const st of [localStorage,sessionStorage])try{st.removeItem(SESSION)}catch{}}
  function saveSession(s){session=s;clearStored();if(s)try{(remember?localStorage:sessionStorage).setItem(SESSION,JSON.stringify(s))}catch{}}
  function normalize(s){
    if(!s||s.version!==1||!Number.isInteger(s.baseYear)||s.baseYear<1900||s.baseYear>2200||!Array.isArray(s.people)||s.people.length<1||s.people.length>2)return null;
    const arr=[];for(const p of s.people){if(!p||typeof p.name!=='string'||!numeric.every(k=>Number.isFinite(p[k])))return null;
      if(![p.current,p.start,p.end].every(Number.isInteger)||p.current<0||p.start<p.current||p.end<=p.start||p.end>120||[p.roth,p.ra,p.rt,p.non,p.na,p.nt].some(x=>x<0)||[p.rr,p.nr].some(x=>x<=-100||x>100)||p.tax<0||p.tax>100)return null;
      arr.push({name:p.name.slice(0,40),...Object.fromEntries(numeric.map(k=>[k,p[k]])),priority:'non'});
    }return {version:1,baseYear:s.baseYear,people:arr};
  }
  function snapshot(){return normalize({version:1,baseYear:Number(baseYearInput.value),people:[...people.querySelectorAll('.person')].map(readPerson)});}
  function applyState(s){const data=normalize(s);if(!data)throw Error('Saved assumptions are invalid.');
    baseYearInput.value=data.baseYear;people.innerHTML='';data.people.forEach((p,i)=>{addPerson(i);const sec=people.lastElementChild;sec.querySelectorAll('[data-key]').forEach(e=>{const v=p[e.dataset.key];if(v!==undefined)e.value=e.dataset.money?groupMoney(String(v)):String(v)});});$('add').disabled=data.people.length===2;render();
  }
  function defaultState(){return {version:1,baseYear:defaultYear,people:[defaults(0)]};}
  function updateUI(){
    $('cloud-status').textContent=notice;
    $('cloud-login-toggle').classList.toggle('hidden',!!session);
    $('cloud-actions').classList.toggle('hidden',!session);
    $('cloud-email-label').textContent=session?.user?.email||'';
    $('cloud-save').disabled=!session||!ready||busy||!dirty;
    $('cloud-load').disabled=!session||busy;
    $('cloud-logout').disabled=busy;
    $('cloud-signin').disabled=busy;
    $('cloud-forgot').disabled=busy;
    $('cloud-save').textContent=conflict?'Replace cloud':'Save';
  }
  function status(s){notice=s;updateUI()}
  async function request(path,method='GET',body,token,prefer){
    const headers={apikey:KEY,'Content-Type':'application/json'};if(token)headers.Authorization='Bearer '+token;if(prefer)headers.Prefer=prefer;
    const r=await fetch(URL+path,{method,headers,cache:'no-store',...(body===undefined?{}:{body:JSON.stringify(body)})});
    const raw=await r.text();let data;try{data=JSON.parse(raw)}catch{data=raw}
    if(!r.ok){const e=Error(data?.msg||data?.message||data?.error_description||'Request failed ('+r.status+')');e.status=r.status;throw e;}return data;
  }
  async function token(){
    if(!session)throw Error('Sign in again.');
    if(session.expires_at*1000>Date.now()+60000)return session.access_token;
    if(!refreshPromise)refreshPromise=(async()=>{
      const refresh=async()=>{let cached=stored(remember?localStorage:sessionStorage);if(cached?.user?.id===session?.user?.id){if(cached.expires_at*1000>Date.now()+60000){session=cached;return cached.access_token}session=cached;}
        const id=session.user.id,s=await request('/auth/v1/token?grant_type=refresh_token','POST',{refresh_token:session.refresh_token});if(s.user?.id!==id)throw Error('Account changed.');saveSession(s);return s.access_token;};
      try{return navigator.locks?await navigator.locks.request('retirement-cloud-refresh',refresh):await refresh()}finally{refreshPromise=null;}
    })();return refreshPromise;
  }
  async function fetchRow(){const t=await token();const rows=await request('/rest/v1/retirement_user_state?user_id=eq.'+encodeURIComponent(session.user.id)+'&select=state,revision','GET',undefined,t);return rows[0]||null;}
  async function writeRow(data,expected){const t=await token(),id=session.user.id;
    if(expected===null){try{const r=await request('/rest/v1/retirement_user_state','POST',{user_id:id,state:data,revision:1},t,'return=representation');return r[0]||null}catch(e){if(e.status===409)return null;throw e;}}
    const r=await request('/rest/v1/retirement_user_state?user_id=eq.'+encodeURIComponent(id)+'&revision=eq.'+expected,'PATCH',{state:data,revision:expected+1,updated_at:new Date().toISOString()},t,'return=representation');return r[0]||null;
  }
  async function loadCloud(interactive=false){
    if(!session||busy)return;
    if(interactive&&dirty&&!confirm('Replace unsaved calculator inputs with the cloud copy?'))return;
    const initial=snapshot(),wasReady=ready;
    busy=true;status('Loading cloud assumptions.');
    try{const r=await fetchRow();if(r){const data=normalize(r.state);if(!data)throw Error('Saved assumptions are invalid.');
      revision=r.revision;lastSaved=data;ready=true;
      const now=snapshot(),editedDuringLoad=!stateEq(now,initial),guestEdited=!wasReady&&!stateEq(initial,normalize(defaultState()));
      if(editedDuringLoad||(guestEdited&&!interactive&&!confirm('Load the existing cloud assumptions instead of the inputs currently on this device?'))){dirty=true;conflict=true;status('Cloud copy available � Load or Replace cloud');}
      else{applyState(data);dirty=false;conflict=false;status('Cloud synced');}
    }else{revision=null;lastSaved=null;dirty=true;ready=true;conflict=false;status('No cloud copy yet � Save to create one');}}
    catch(e){ready=false;status('Cloud load failed: '+e.message)}finally{busy=false;updateUI()}
  }
  async function sync(explicit=false){
    clearTimeout(timer);if(!session||!ready||busy||!dirty)return;
    if(conflict&&!explicit)return;
    if(conflict&&explicit&&!confirm('Replace the newer cloud assumptions with the inputs on this device?'))return;
    const data=snapshot();if(!data){status('Complete valid inputs before saving');return;}
    busy=true;status('Saving.');
    try{
      if(conflict&&explicit){const r=await fetchRow();revision=r?.revision??null;}
      const row=await writeRow(data,revision);
      if(!row){conflict=true;dirty=true;status('Cloud changed on another device � Load or Replace cloud');return;}
      revision=row.revision;lastSaved=data;conflict=false;dirty=!stateEq(snapshot(),data);status(dirty?'Unsaved changes':'Cloud synced');
    }catch(e){status('Save failed: '+e.message)}finally{busy=false;updateUI();if(dirty&&!conflict&&lastSaved&&snapshot()&&!stateEq(snapshot(),data))queue();}
  }
  function queue(){if(!session||!ready||conflict)return;clearTimeout(timer);timer=setTimeout(()=>sync(false),900);}
  function changed(){if(!session||!ready)return;const data=snapshot();dirty=!stateEq(data,lastSaved);status(data?dirty?'Unsaved changes':'Cloud synced':'Complete valid inputs before saving');if(dirty&&data)queue();}
  $('cloud-login-toggle').addEventListener('click',()=>$('cloud-form').classList.toggle('hidden'));
  $('cloud-form').addEventListener('submit',async e=>{
    e.preventDefault();if(busy)return;const email=$('cloud-email').value.trim(),password=$('cloud-password').value;if(!email||!password)return;
    busy=true;status('Signing in.');try{const s=await request('/auth/v1/token?grant_type=password','POST',{email,password});if(!s.access_token||!s.user?.id)throw Error('Invalid sign-in response.');remember=$('cloud-remember').checked;saveSession(s);$('cloud-password').value='';$('cloud-form').classList.add('hidden');ready=false;dirty=false;conflict=false;revision=null;lastSaved=null;}
    catch(e){status('Sign-in failed: '+e.message)}finally{busy=false;updateUI()}
    if(session)await loadCloud();
  });
  $('cloud-forgot').addEventListener('click',async()=>{
    const email=$('cloud-email').value.trim();if(!email){status('Enter your email first');return;}if(busy)return;
    busy=true;status('Requesting password reset.');try{await request('/auth/v1/recover?redirect_to='+encodeURIComponent(RECOVERY),'POST',{email});status('Check email. The link opens WOD Trainer to reset your shared password.');}catch(e){status('Reset request failed: '+e.message)}finally{busy=false;updateUI();}
  });
  $('cloud-save').addEventListener('click',()=>sync(true));$('cloud-load').addEventListener('click',()=>loadCloud(true));
  $('cloud-logout').addEventListener('click',async()=>{
    if(busy||!session)return;if(dirty&&!confirm('Sign out without saving the current inputs?'))return;
    clearTimeout(timer);busy=true;try{await request('/auth/v1/logout?scope=local','POST',undefined,await token());}catch{}
    saveSession(null);ready=false;revision=null;lastSaved=null;dirty=false;conflict=false;busy=false;applyState(defaultState());status('Signed out � local mode');
  });
  document.addEventListener('input',e=>{if(e.target===baseYearInput||e.target.closest('.person'))changed()});
  document.addEventListener('change',e=>{if(e.target===baseYearInput||e.target.closest('.person'))changed()});
  document.addEventListener('click',e=>{if(e.target.closest('#add,#reset,.remove'))changed()});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&session&&ready&&!dirty&&!busy)loadCloud()});
  window.addEventListener('beforeunload',e=>{if(session&&dirty){e.preventDefault();e.returnValue='';}});
  try{session=stored(localStorage);remember=!!session;if(!session)session=stored(sessionStorage);if(!session?.user?.id||!session?.access_token)session=null;}catch{session=null;}
  updateUI();if(session)loadCloud();
})();

