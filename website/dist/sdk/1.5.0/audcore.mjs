/** Audcore browser SDK 1.5.0 — public local WebSocket resource API v1. */
export const SDK_VERSION = '1.5.0';
export class AudcoreError extends Error {
  constructor(status, data) { super(data?.error?.message || `API error ${status}`); this.name='AudcoreError';this.status=status;this.code=data?.error?.code || 'api_error'; }
}
function browserStore() {
  let db;
  async function database() {
    if (!globalThis.indexedDB) return null;
    return db ||= new Promise((resolve,reject)=>{const r=indexedDB.open('audcore-sdk',1);r.onupgradeneeded=()=>r.result.createObjectStore('credentials');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
  }
  async function run(key,value,write) {
    const d=await database();if(!d)return null;
    return new Promise((resolve,reject)=>{const tx=d.transaction('credentials',write?'readwrite':'readonly');const store=tx.objectStore('credentials');const r=write?(value==null?store.delete(key):store.put(value,key)):store.get(key);tx.oncomplete=()=>resolve(r.result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});
  }
  return {get:key=>run(key,null,false),set:(key,value)=>run(key,value,true),delete:key=>run(key,null,true)};
}
function linkBody(body, {skipLink} = {}) {
  if (skipLink === undefined) return body;
  if (typeof skipLink !== 'boolean') throw new TypeError('skipLink must be a boolean');
  return {...body,skip_link:skipLink};
}
function effectParameter(p) {
  return {
    id:Number(p.id), title:p.name, shortTitle:p.short_name, units:p.units,
    normalized:p.normalized, plain:p.plain ?? null, display:p.display ?? null, names:p.names ?? null,
    writable:p.writable, defaultNormalized:p.default_normalized, stepCount:p.step_count,
    ...(p.queued_normalized === undefined ? {} : {queued_normalized:p.queued_normalized})
  };
}
export class AudcoreClient {
  constructor({url='ws://127.0.0.1:38533/api/v1',appName='Audcore SDK',storage=browserStore(),WebSocket=globalThis.WebSocket,reconnect=true}={}) {
    const command = (method,params={}) => this.request("POST","/commands",{method,params});
    const storageArea = area => Object.freeze({
      get: key => command(area+".storage.get",{key}),
      set: (key,value) => command(area+".storage.set",{key,value}),
      remove: key => command(area+".storage.remove",{key}),
      keys: () => command(area+".storage.keys"),
      clear: () => command(area+".storage.clear")
    });
    this.local=Object.freeze({storage:storageArea("local")});
    this.settings=Object.freeze({open:()=>this.app.showSettings()});
    this.meters=Object.freeze({
      setLoudness:async enabled=>{
        if(typeof enabled!=="boolean")throw new TypeError("Invalid loudness option");
        const meters=[...this.subscriptions].filter(s=>s.resource==="/meters"&&!s.cancelled&&s.id);
        if(!meters.length)throw new Error("Subscribe to meters first");
        await Promise.all(meters.map(async sub=>{
          await this.request("PATCH","/subscriptions/"+sub.id,{loudness:enabled});
          sub.loudness=enabled;
        }));
      },
      subscribe:async(listener,options={})=>{
        const sub=await this.subscribe("/meters",options,listener);
        return ()=>sub.unsubscribe();
      }
    });
    this.linking=Object.freeze({
      setShortcutRules: (rules) => command("linking.setShortcutRules", { rules }),
      getGroup: (id) => command("linking.getGroup", { id }),
      setGroup: (id, group, controls) => command("linking.setGroup", { id, group, controls }),
      setRecordingGroup: (id, group) => command("linking.setRecordingGroup", { id, group }),
    });
    this.history=Object.freeze({
      getState: () => command("history.getState"),
      beginEdit: () => command("history.beginEdit"),
      endEdit: () => command("history.endEdit"),
      undo: () => command("history.undo"),
      redo: () => command("history.redo"),
    });
    this.transport=Object.freeze({
      getPlaying: () => command("transport.getPlaying"),
      setPlaying: (playing) => command("transport.setPlaying", { playing }),
    });
    this.recording=Object.freeze({
      getSettings: () => command("recording.getSettings"),
      updateSettings: (settings) => command("recording.updateSettings", { ...settings }),
    });
    this.audio=Object.freeze({
      getDevices: () => command("audio.getDevices"),
      getStatus: () => command("audio.getStatus"),
      selectDevice: (deviceId) => command("audio.selectDevice", { deviceId }),
      setSampleRate: (rate) => command("audio.setSampleRate", { rate }),
      setBufferFrames: (frames) => command("audio.setBufferFrames", { frames }),
      start: () => command("audio.start"),
      stop: () => command("audio.stop"),
      setTestTone: (on, hz=440) => command("audio.setTestTone", { on, hz }),
    });
    this.plugins=Object.freeze({
      getScanDirs: () => command("plugins.getScanDirs"),
      setScanDirs: (dirs) => command("plugins.setScanDirs", { dirs }),
      rescan: (full=false) => command("plugins.rescan", { full }),
    });
    this.app=Object.freeze({
      showConsole: () => command("app.showConsole"),
      showSettings: () => command("app.showSettings"),
      quit: () => command("app.quit"),
      restart: () => command("app.restart"),
    });
    this.document=Object.freeze({
      storage: storageArea("document"),
      new: () => command("document.new"),
      open: () => command("document.open"),
      save: () => command("document.save"),
    });
    this.appearance=Object.freeze({
      setTheme: (theme) => command("appearance.setTheme", { theme }),
      setScale: (scale) => command("appearance.setScale", { scale }),
    });
    this.window=Object.freeze({
      getBounds: () => command("window.getBounds"),
      setBounds: (bounds) => command("window.setBounds", bounds),
      getDisplays: () => command("window.getDisplays"),
      minimize: () => command("window.minimize"),
      toggleMaximize: () => command("window.toggleMaximize"),
      close: () => command("window.close"),
      setAlwaysOnTop: (enabled) => command("window.setAlwaysOnTop", { enabled }),
    });
    this.performance=Object.freeze({
      open: () => command("performance.open"),
    });
    this.menu=Object.freeze({
      openSystem: (anchor) => command("menu.openSystem", { anchor }),
      openTransport: (anchor) => command("menu.openTransport", { anchor }),
      openAddSend: (id, anchor) => command("menu.openAddSend", { id, anchor }),
      openSend: (id, index, anchor, expected) => command("menu.openSend", { id, index, anchor, expected }),
      openSendPrimary: (id, index, anchor, expected) => command("menu.openSendPrimary", { id, index, anchor, expected }),
      openInput: (id, anchor) => command("menu.openInput", { id, anchor }),
      openAddChannel: (anchor) => command("menu.openAddChannel", { anchor }),
      openChannelSettings: (id) => command("menu.openChannelSettings", { id }),
      openChannelList: (anchor) => command("menu.openChannelList", { anchor }),
      openChannel: (id, anchor, inputContext) => command("menu.openChannel", { id, anchor, inputContext }),
      openInputContext: (id, anchor) => command("menu.openInputContext", { id, anchor }),
      openShortcut: (id, anchor) => command("menu.openShortcut", { id, anchor }),
      openRecording: (id, anchor) => command("menu.openRecording", { id, anchor }),
      openLink: (id, anchor) => command("menu.openLink", { id, anchor }),
      openLinkSettings: (id, anchor) => command("menu.openLinkSettings", { id, anchor }),
      openSolo: (id, anchor) => command("menu.openSolo", { id, anchor }),
      openEffect: (effectId, anchor) => command("menu.openEffect", { effectId, anchor }),
    });
    this.channel=Object.freeze({
      clearSolo: () => command("channel.clearSolo"),
      setChannelMode: (id, mode) => command("channel.setChannelMode", { id, mode }),
      getMidiInputs: (id) => command("channel.getMidiInputs", { id }),
      setMidiInput: (id, deviceId, channel = null) => command("channel.setMidiInput", { id, deviceId, channel }),
      releaseMidi: (id, deviceId, target, sendId = null) => command("channel.releaseMidi", { id, deviceId, target, sendId }),
      getSendTargets: (id) => command("channel.getSendTargets", { id }),
      add: (mode) => command("channel.add", { mode }),
      addNode: (kind, index, binding) => command("channel.addNode", { kind, index, binding }),
      remove: (id) => command("channel.remove", { id }),
      setName: (id, name) => command("channel.setName", { id, name }),
      setHidden: (id, hidden) => command("channel.setHidden", { id, hidden }),
      showHidden: () => command("channel.showHidden"),
      setInput: (id, index) => command("channel.setInput", { id, index }),
      setOrder: (ids, expected) => command("channel.setOrder", { ids, expected }),
      setMutes: (items) => command("channel.setMutes", { items }),
      setGains: (items) => command("channel.setGains", { items }),
      setSolos: (items) => command("channel.setSolos", { items }),
      setRecordings: (items) => command("channel.setRecordings", { items }),
      setFxBypasses: (items) => command("channel.setFxBypasses", { items }),
      addSend: (id, targetId) => command("channel.addSend", { id, targetId }),
      setSendLevel: (id, index, db, expected) => command("channel.setSendLevel", { id, index, db, expected }),
      setSendEnabled: (id, index, enabled, expected) => command("channel.setSendEnabled", { id, index, enabled, expected }),
      setSendTap: (id, index, tap, expected) => command("channel.setSendTap", { id, index, tap, expected }),
      removeSend: (id, index, expected) => command("channel.removeSend", { id, index, expected }),
      removeSends: (routes) => command("channel.removeSends", { routes }),
      moveSend: (id, from, to, expected) => command("channel.moveSend", { id, from, to, expected }),
      setGain:(id,db,options)=>this.updateChannel(id,{gain_db:db},options),
      setMute:(id,muted,options)=>this.updateChannel(id,{mute:muted},options),
      setSolo:(id,solo,options)=>this.setSolo(id,solo,options),
      setSoloSafe:(id,safe)=>this.setSoloSafe(id,safe),
      setFxBypass:(id,bypass,options)=>this.updateChannel(id,{fx_bypass:bypass},options),
      setRecording:(index,recording,options)=>this.setChannelRecording(index,recording,options),
      getPan:id=>this.getPan(id),
      setPan:(id,degrees)=>this.setPan(id,degrees),
      setPanRotation:(id,seconds)=>this.setPanRotation(id,seconds),
      setPhase:(id,degrees)=>this.updateChannel(id,{phase:degrees}),
      setAlignRight:(id,right)=>this.updateChannel(id,{align_right:right})
    });
    this.effect=Object.freeze({
      openBrowser: (id) => command("effect.openBrowser", { id }),
      getCatalog: () => command("effect.getCatalog"),
      add: (id, entry) => command("effect.add", { id, entry }),
      getPrimary: (effectId) => command("effect.getPrimary", { effectId }),
      openEditor: (effectId) => command("effect.openEditor", { effectId }),
      copyTo: (effectId, target, index) => command("effect.copyTo", { effectId, target, index }),
      move: (effectId, index) => command("effect.move", { effectId, index }),
      moveSlot: (effectId, index) => command("effect.moveSlot", { effectId, index }),
      remove: (effectId) => command("effect.remove", { effectId }),
      setPrimary: (effectId, parameter, normalized) => command("effect.setPrimary", { effectId, parameter, normalized }),
      resetPrimary: (effectId, parameter) => command("effect.resetPrimary", { effectId, parameter }),
      setBypasses: (items) => command("effect.setBypasses", { items }),
      setBypass:(id,bypass,options)=>this.updateEffect(id,{bypass},options),
      setWet:(id,wet)=>this.updateEffect(id,{wet}),
      setOffline:(id,offline)=>this.updateEffect(id,{offline}),
      onParameters:async (id,listener,options={})=>{
        if (typeof listener !== 'function') throw new TypeError('A parameter listener is required');
        const values=new Map();
        const subscription=await this.subscribe(`/effects/${encodeURIComponent(id)}/parameters`,options,(data,event)=>{
          if (event.event==='removed') {
            values.clear();
            listener([{instance:Number(id),parameters:null}]);
            return;
          }
          if (event.event==='snapshot') {
            values.clear();
            for (const item of data) if (!item.hidden) values.set(item.id,effectParameter(item));
          } else {
            const current=values.get(data.id);
            if (!current) return;
            values.set(data.id,{...current,normalized:data.normalized,plain:data.plain??null,display:data.display??null});
          }
          listener([{instance:Number(id),parameters:structuredClone([...values.values()])}]);
        });
        return ()=>subscription.unsubscribe();
      },
      getParameters:async id=>(await this.getParameters(id)).filter(p=>!p.hidden).map(effectParameter),
      getParameter:async (id,parameter)=>{
        const p=await this.request('GET',`/effects/${encodeURIComponent(id)}/parameters/${encodeURIComponent(parameter)}`);
        if (p.hidden) throw new RangeError('parameter unavailable');
        return effectParameter(p);
      },
      setParameter:async (id,parameter,normalized)=>effectParameter(await this.setParameter(id,parameter,normalized))
    });
    const parsed=new URL(url);
    if(parsed.protocol!=='ws:'||parsed.hostname!=='127.0.0.1'||parsed.pathname!=='/api/v1'||parsed.search||parsed.hash)throw new TypeError('Use ws://127.0.0.1:port/api/v1');
    this.url=url;this.appName=appName;this.storage=storage;this.WebSocket=WebSocket;this.reconnect=reconnect;this.state='disconnected';this.listeners=new Map();this.pending=new Map();this.subscriptions=new Set();this.early=new Map();this.sequence=0;this.closed=true;this.key=`${url}:${appName}`;
  }
  on(event,callback) { let callbacks=this.listeners.get(event);if(!callbacks)this.listeners.set(event,callbacks=new Set());callbacks.add(callback);return()=>callbacks.delete(callback); }
  _emit(event,data) {for(const cb of this.listeners.get(event)||[]){try{cb(data);}catch(error){if(event!=='error')this._emit('error',error);}}}
  _state(state){this.state=state;this._emit('state',state);}
  async connect(){
    if(this.state==='connected')return this;
    if(this.connecting)return this.connecting;
    this.closed=false;
    this.connectedOnce=false;
    this.connecting=(async()=>{
      this.token=await this.storage.get(this.key).catch(()=>null);
      if(this.closed)throw new Error('连接已取消');
      return new Promise((resolve,reject)=>{this.resolveConnect=resolve;this.rejectConnect=reject;this._open();});
    })().finally(()=>{this.connecting=null;});
    return this.connecting;
  }
  _open(){
    if(this.closed)return;
    this._state('connecting');this.early.clear();
    const socket=this.socket=new this.WebSocket(this.url);
    let helloId,retryCredential=false;
    const handshakeTimer=setTimeout(()=>{this._emit('error',new Error('声核连接或授权超时'));socket.close();},135000);
    socket.addEventListener('open',()=>{helloId=String(++this.sequence);socket.send(JSON.stringify({id:helloId,method:'POST',path:'/connections',body:{app_name:this.appName,...(this.token?{token:this.token}:{})}}));});
    socket.addEventListener('message',async({data})=>{
      if(socket!==this.socket)return;
      let m;try{m=JSON.parse(data);}catch{return;}
      if(m.id===helloId){
        if(m.status===401){this.token=null;retryCredential=true;await this.storage.delete(this.key).catch(()=>{});socket.close();return;}
        if(m.status===202){this._state('authorization-pending');this._emit('authorization-pending',m.data);return;}
        if(m.status===200){clearTimeout(handshakeTimer);this.instanceId=m.data.instance_id;this._authorized();return;}
        this.closed=true;this.rejectConnect?.(new AudcoreError(m.status,m.data));socket.close();return;
      }
      if(m.event==='authorized'){clearTimeout(handshakeTimer);this.token=m.data.token;this.instanceId=m.data.instance_id;await this.storage.set(this.key,this.token).catch(error=>this._emit('error',error));if(socket===this.socket&&!this.closed)this._authorized();return;}
      if(m.event==='rejected'||m.event==='revoked'){this.closed=true;this.token=null;await this.storage.delete(this.key).catch(()=>{});const error=new AudcoreError(403,{error:{code:m.event,message:m.event==='rejected'?'声核拒绝了连接':'授权已撤销'}});this.rejectConnect?.(error);this._emit(m.event,error);socket.close();return;}
      if(m.id){const p=this.pending.get(m.id);if(p){clearTimeout(p.timer);this.pending.delete(m.id);m.status>=200&&m.status<300?p.resolve(m.data):p.reject(new AudcoreError(m.status,m.data));}return;}
      if(m.subscription_id){const sub=[...this.subscriptions].find(s=>s.id===m.subscription_id);if(sub)this._deliver(sub,m);else{if(this.early.size<32){let events=this.early.get(m.subscription_id);if(!events)this.early.set(m.subscription_id,events=[]);if(events.length<128)events.push(m);}}}
    });
    socket.addEventListener('error',()=>this._emit('error',new Error('无法连接声核，请检查本地 API 开关、地址及浏览器的本地网络权限')));
    socket.addEventListener('close',()=>{
      clearTimeout(handshakeTimer);if(socket!==this.socket)return;this._state('disconnected');for(const p of this.pending.values()){clearTimeout(p.timer);p.reject(new Error('连接已断开'));}this.pending.clear();for(const s of this.subscriptions)s.id=null;
      if(!this.closed&&this.reconnect&&(this.connectedOnce||retryCredential)){this.timer=setTimeout(()=>this._open(),800);}else{this.closed=true;this.rejectConnect?.(new Error('无法连接声核或授权等待已结束，请检查本地 API 开关和地址后重试'));this.resolveConnect=null;this.rejectConnect=null;}
    });
  }
  async _authorized(){
    this.connectedOnce=true;
    this._state('connected');this.resolveConnect?.(this);this.resolveConnect=null;this.rejectConnect=null;
    for(const s of [...this.subscriptions])if(!s.cancelled&&!s.id&&!s.loading){try{await this._subscribe(s);}catch(error){this._emit('error',error);}}
  }
  _deliver(sub,event){if(event.event==='subscription-error'){sub.cancelled=true;this.subscriptions.delete(sub);this._emit('error',new AudcoreError(event.status,event.data));return;}if(!sub.cancelled){try{sub.callback(event.data,event);}catch(error){this._emit('error',error);}}}
  request(method,path,body){
    if(this.state!=='connected')return Promise.reject(new Error('请先连接并在声核中允许'));
    const id=String(++this.sequence);
    return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{this.pending.delete(id);reject(new Error('API 请求超时'));},15000);this.pending.set(id,{resolve,reject,timer});try{this.socket.send(JSON.stringify({id,method,path,...(body===undefined?{}:{body})}));}catch(error){clearTimeout(timer);this.pending.delete(id);reject(error);}});
  }
  getSolo(){return this.request('GET','/solo');}
  setSolo(channel,on,options){return this.request('PATCH','/solo',linkBody({channel,on},options));}
  setSoloSafe(channel,safe){return this.request('PATCH','/solo',{channel,safe});}
  clearSolo(){return this.request('PATCH','/solo',{clear:true});}
  getRecording(){return this.request('GET','/recording');}
  getRecordingSettings(){return this.request('GET','/recording/settings');}
  updateRecordingSettings(settings){return this.request('PATCH','/recording/settings',settings);}
  getChannelRecording(index){return this.request('GET',`/recording/channels/${encodeURIComponent(index)}`);}
  setChannelRecording(index,active,options){return this.request('PATCH',`/recording/channels/${encodeURIComponent(index)}`,linkBody({active},options));}
  getInfo(){return this.request('GET','/info');}
  getDevices(){return this.request('GET','/devices');}
  getStatus(){return this.request('GET','/status');}
  getChannels(){return this.request('GET','/channels');}
  getChannel(id){return this.request('GET',`/channels/${encodeURIComponent(id)}`);}
  async getPan(id){const {pan,pan_rotation}=await this.getChannel(id);return {pan,pan_rotation};}
  setPan(id,degrees){return this.updateChannel(id,{pan:degrees});}
  setPanRotation(id,seconds){return this.updateChannel(id,{pan_rotation:seconds});}
  updateChannel(id,body,options){return this.request('PATCH',`/channels/${encodeURIComponent(id)}`,linkBody(body,options));}
  getEffects(channelId){return this.request('GET',`/channels/${encodeURIComponent(channelId)}/effects`);}
  updateEffect(id,body,options){return this.request('PATCH',`/effects/${encodeURIComponent(id)}`,linkBody(body,options));}
  getParameters(effectId){return this.request('GET',`/effects/${encodeURIComponent(effectId)}/parameters`);}
  setParameter(effectId,parameterId,normalized){return this.request('PATCH',`/effects/${encodeURIComponent(effectId)}/parameters/${encodeURIComponent(parameterId)}`,{normalized});}
  async _subscribe(sub){
    sub.loading=true;let data;try{data=await this.request('POST','/subscriptions',{resource:sub.resource,frequency_hz:sub.frequencyHz,...(sub.loudness?{loudness:true}:{})});}finally{sub.loading=false;}sub.id=data.subscription_id;
    if(sub.cancelled){await this.request('DELETE',`/subscriptions/${sub.id}`).catch(()=>{});return;}
    for(const e of this.early.get(sub.id)||[])this._deliver(sub,e);this.early.delete(sub.id);
  }
  async subscribe(resource,{frequencyHz=10,loudness=false}={},callback){
    if(typeof loudness!=="boolean"||(loudness&&resource!=="/meters"))throw new TypeError("Invalid loudness option");
    if(typeof callback!=='function')throw new TypeError('A subscription callback is required');
    const sub={resource,frequencyHz,loudness,callback,id:null,cancelled:false};this.subscriptions.add(sub);
    try{await this._subscribe(sub);}catch(error){this.subscriptions.delete(sub);throw error;}
    return {unsubscribe:async()=>{if(sub.cancelled)return;sub.cancelled=true;this.subscriptions.delete(sub);if(sub.id&&this.state==='connected')await this.request('DELETE',`/subscriptions/${sub.id}`).catch(()=>{});}};
  }
  async disconnect(){this.closed=true;clearTimeout(this.timer);this.rejectConnect?.(new Error('连接已取消'));this.rejectConnect=null;this.resolveConnect=null;for(const s of this.subscriptions)s.cancelled=true;this.subscriptions.clear();this.early.clear();this.socket?.close();this._state('disconnected');}
  async forgetAuthorization(){await this.disconnect();this.token=null;await this.storage.delete(this.key);}
}
