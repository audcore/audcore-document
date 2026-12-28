export declare const SDK_VERSION: '1.5.0';
export type PanRotation = -16|-8|-4|-2|-1|0|1|2|4|8|16;
export interface PanState { pan:number; pan_rotation:PanRotation }
export interface MidiDevice { id:string; name:string; stable:boolean; kind?:"plugin"; effectUuid?:string; bus?:number }
export interface MidiBinding { device:string; channel?:number }
export interface MidiState { midiInput:MidiBinding|null; open:boolean }
export interface MidiInputs extends MidiState { devices:MidiDevice[]; sends:{index:number;sendId:string;target:string;enabled:boolean;expected:unknown}[] }
export interface Channel extends PanState { id:string; index:number; name:string; gain_db:number; mute:boolean; color:string|null; display_name:string; hidden:boolean; visual_index:number|null; align_right:boolean; fx_bypass:boolean; channel_mode:0|1|2; phase:number; inputs:number[]; virtual_input?:string|null; midi_input:MidiBinding|null; sends:unknown[] }
export interface Effect { id:string; name:string|null; bypass:boolean; wet:number; available:boolean; offline?:boolean; missing?:boolean; missing_reason?:string|null }
export interface ChannelUpdate extends Partial<PanState> { gain_db?:number; mute?:boolean; fx_bypass?:boolean; channel_mode?:0|1|2; phase?:number; align_right?:boolean }
export interface SoloState { selected:number[]; safe:number[]; excluded:number[] }
export interface RecordingSettings { directory:string; format:string }
export interface RecordingState { chain:number; active:boolean; stopping:boolean; path:string; error:string|null }
export interface RecordingSnapshot { settings:RecordingSettings; channels:RecordingState[] }
export interface Parameter { short_name:string; hidden?:boolean; names?:EffectParameter["names"]; queued_normalized?:number; id:string; name:string; units:string; normalized:number; default_normalized:number; step_count:number; writable:boolean; plain:number|null; display:string|null }
export interface ApiEvent<T=unknown> { event:'snapshot'|'update'|'removed'|'subscription-error'; subscription_id:string; resource:string; data:T; sequence:number; status?:number }
export interface Subscription { unsubscribe():Promise<void> }
export interface CredentialStore { get(key:string):Promise<string|null|undefined>; set(key:string,value:string):Promise<unknown>; delete(key:string):Promise<unknown> }
export declare class AudcoreError extends Error { status:number; code:string }
export interface EffectParameter {
  id:number; title:string; shortTitle:string; units:string; normalized:number; defaultNormalized:number;
  stepCount:number; writable:boolean; plain:number|null; display:string|null; queued_normalized?:number;
  names:{zh:string|null;en:string|null;ja:string|null}|null;
}
export interface LinkOptions { skipLink?:boolean }
export interface WindowRect { x:number; y:number; width:number; height:number }
export interface WindowBounds extends WindowRect { dpi:number; alwaysOnTop:boolean }
export interface Display { bounds:WindowRect; workArea:WindowRect; dpi:number; primary:boolean }
export interface MenuAnchor { x:number; y:number }
export interface ShortcutRules {
  channelMutes?:Record<string,Partial<Record<"mute"|"unmute",Array<{chainUuid:string;muted:boolean}>>>>;
  effectBypasses?:Record<string,Partial<Record<"bypass"|"unbypass",Array<{effectUuid:string;bypass:boolean}>>>>;
}
export interface Accepted { accepted:true }
export interface AudioDevice { id:string; name:string; host_api:string; channels:number }
export interface AudioDevices { inputs:AudioDevice[]; outputs:AudioDevice[]; backend:string|null; input:string|null; output:string|null }
export interface AudioStatus { running:boolean; sampleRate:number; bufferFrames:number; latencyMs:number; xruns:number }
export interface HistoryState { undo:number; redo:number; undo_label:string|null; redo_label:string|null }
export interface LinkControls { mute:boolean; gain:boolean; fx:boolean; slots:boolean; solo:boolean }
export type RecordingGroup = "A"|"B"|"C"|"D"|"E"|null;
export interface LinkGroup { group:string|null; controls:LinkControls; recordingGroup:RecordingGroup }
export interface SendTarget { targetId:string; dest:unknown }
export interface CatalogEntry { name:string; path:string; [key:string]:unknown }
export interface PrimaryParameter { id:number; label:string; normalized:number; default_normalized:number; minimum:number; maximum:number; step:number; skew:number; inverted:boolean; units:string }
export interface Meter { id:number; peak_l:number; peak_r:number; rms:number; loudness?:number; stereo_loudness?:[number,number] }
export interface StorageArea {
  get(key:string):Promise<unknown>; set(key:string,value:unknown):Promise<null>;
  remove(key:string):Promise<null>; keys():Promise<string[]>; clear():Promise<null>;
}
export declare class AudcoreClient {
  readonly local: Readonly<{storage:StorageArea}>;
  readonly settings: Readonly<{open():Promise<Accepted>}>;
  readonly meters: Readonly<{
    setLoudness(enabled:boolean):Promise<void>;
    subscribe(listener:(meters:Meter[])=>void,options?:{frequencyHz?:number;loudness?:boolean}):Promise<()=>Promise<void>>;
  }>;
  readonly linking: Readonly<{
    setShortcutRules(rules:ShortcutRules|null):Promise<Accepted>;
    getGroup(id:string):Promise<LinkGroup>;
    setGroup(id:string,group:string|null,controls?:Partial<LinkControls>):Promise<Accepted>;
    setRecordingGroup(id:string,group:RecordingGroup):Promise<Accepted>;
  }>;
  readonly history: Readonly<{
    getState():Promise<HistoryState>;
    beginEdit():Promise<Accepted>;
    endEdit():Promise<Accepted>;
    undo():Promise<Accepted>;
    redo():Promise<Accepted>;
  }>;
  readonly transport: Readonly<{
    getPlaying():Promise<boolean>;
    setPlaying(playing:boolean):Promise<Accepted>;
  }>;
  readonly recording: Readonly<{
    getSettings():Promise<RecordingSettings>;
    updateSettings(settings:Partial<RecordingSettings>):Promise<RecordingSettings>;
  }>;
  readonly audio: Readonly<{
    getDevices():Promise<AudioDevices>;
    getStatus():Promise<AudioStatus>;
    selectDevice(deviceId:string):Promise<Accepted>;
    setSampleRate(rate:number):Promise<Accepted>;
    setBufferFrames(frames:number):Promise<Accepted>;
    start():Promise<Accepted>;
    stop():Promise<Accepted>;
    setTestTone(on:boolean,hz?:number):Promise<Accepted>;
  }>;
  readonly plugins: Readonly<{
    getScanDirs():Promise<string[]>;
    setScanDirs(dirs:string[]):Promise<Accepted>;
    rescan(full?:boolean):Promise<Accepted>;
  }>;
  readonly app: Readonly<{
    showConsole():Promise<Accepted>;
    showSettings():Promise<Accepted>;
    quit():Promise<Accepted>;
    restart():Promise<Accepted>;
  }>;
  readonly document: Readonly<{
    readonly storage:StorageArea;
    new():Promise<Accepted>;
    open():Promise<Accepted>;
    save():Promise<Accepted>;
  }>;
  readonly appearance: Readonly<{
    setTheme(theme:string):Promise<Accepted>;
    setScale(scale:number):Promise<Accepted>;
  }>;
  readonly window: Readonly<{
    getBounds():Promise<WindowBounds>;
    setBounds(bounds:Partial<WindowRect>):Promise<null>;
    getDisplays():Promise<Display[]>;
    minimize():Promise<Accepted>;
    toggleMaximize():Promise<Accepted>;
    close():Promise<Accepted>;
    setAlwaysOnTop(enabled:boolean):Promise<Accepted>;
  }>;
  readonly performance: Readonly<{
    open():Promise<Accepted>;
  }>;
  readonly menu: Readonly<{
    openSystem(anchor:MenuAnchor):Promise<Accepted>;
    openTransport(anchor:MenuAnchor):Promise<Accepted>;
    openAddSend(id:string,anchor:MenuAnchor):Promise<Accepted>;
    openSend(id:string,index:number,anchor:MenuAnchor,expected?:unknown):Promise<Accepted>;
    openSendPrimary(id:string,index:number,anchor:MenuAnchor,expected?:unknown):Promise<Accepted>;
    openInput(id:string,anchor:MenuAnchor):Promise<Accepted>;
    openAddChannel(anchor:MenuAnchor):Promise<Accepted>;
    openChannelSettings(id:string):Promise<Accepted>;
    openChannelList(anchor:MenuAnchor):Promise<Accepted>;
    openChannel(id:string,anchor:MenuAnchor,inputContext?:boolean):Promise<Accepted>;
    openInputContext(id:string,anchor:MenuAnchor):Promise<Accepted>;
    openShortcut(id:string,anchor:MenuAnchor):Promise<Accepted>;
    openRecording(id:string,anchor:MenuAnchor):Promise<Accepted>;
    openLink(id:string,anchor:MenuAnchor):Promise<Accepted>;
    openLinkSettings(id:string,anchor:MenuAnchor):Promise<Accepted>;
    openSolo(id:string,anchor:MenuAnchor):Promise<Accepted>;
    openEffect(effectId:string,anchor:MenuAnchor):Promise<Accepted>;
  }>;
  readonly channel: Readonly<{
    clearSolo():Promise<Accepted>;
    setChannelMode(id:string,mode:0|1|2):Promise<Accepted>;
    getMidiInputs(id:string):Promise<MidiInputs>;
    setMidiInput(id:string,deviceId:string|null,channel?:number|null):Promise<MidiState>;
    releaseMidi(id:string,deviceId:string,target:string,sendId?:string|null):Promise<{queued:true}>;
    getSendTargets(id:string):Promise<SendTarget[]>;
    add(mode:0|1|null):Promise<Accepted>;
    addNode(kind:"input"|"output",index:number,binding:unknown[]):Promise<Accepted>;
    remove(id:string):Promise<Accepted>;
    setName(id:string,name:string):Promise<Accepted>;
    setHidden(id:string,hidden:boolean):Promise<Accepted>;
    showHidden():Promise<Accepted>;
    setInput(id:string,index:number|null):Promise<Accepted>;
    setOrder(ids:string[],expected?:unknown[]):Promise<Accepted>;
    setMutes(items:{id:string;muted:boolean}[]):Promise<Accepted>;
    setGains(items:{id:string;db:number}[]):Promise<Accepted>;
    setSolos(items:{id:string;solo:boolean}[]):Promise<Accepted>;
    setRecordings(items:{id:string;recording:boolean}[]):Promise<Accepted>;
    setFxBypasses(items:{id:string;bypass:boolean}[]):Promise<Accepted>;
    addSend(id:string,targetId:string):Promise<Accepted>;
    setSendLevel(id:string,index:number,db:number,expected?:unknown):Promise<Accepted>;
    setSendEnabled(id:string,index:number,enabled:boolean,expected?:unknown):Promise<Accepted>;
    setSendTap(id:string,index:number,tap:number,expected?:unknown):Promise<Accepted>;
    removeSend(id:string,index:number,expected?:unknown):Promise<Accepted>;
    removeSends(routes:{id:string;index:number;expected?:unknown}[]):Promise<Accepted>;
    moveSend(id:string,from:number,to:number,expected:unknown[]):Promise<Accepted>;
    setGain(id:string,db:number,options?:LinkOptions):Promise<Channel>;
    setMute(id:string,muted:boolean,options?:LinkOptions):Promise<Channel>;
    setSolo(id:string,solo:boolean,options?:LinkOptions):Promise<SoloState>;
    setSoloSafe(id:string,safe:boolean):Promise<SoloState>;
    setFxBypass(id:string,bypass:boolean,options?:LinkOptions):Promise<Channel>;
    setRecording(index:number,recording:boolean,options?:LinkOptions):Promise<RecordingState>;
    getPan(id:string):Promise<PanState>;
    setPan(id:string,degrees:number):Promise<Channel>;
    setPanRotation(id:string,seconds:PanRotation):Promise<Channel>;
    setPhase(id:string,degrees:number):Promise<Channel>;
    setAlignRight(id:string,right:boolean):Promise<Channel>;
  }>;
  readonly effect: Readonly<{
    openBrowser(id:string):Promise<Accepted>;
    getCatalog():Promise<CatalogEntry[]>;
    add(id:string,entry:CatalogEntry):Promise<Accepted>;
    getPrimary(effectId:string):Promise<PrimaryParameter|null>;
    openEditor(effectId:string):Promise<Accepted>;
    copyTo(effectId:string,target:string,index:number):Promise<Accepted>;
    move(effectId:string,index:number):Promise<Accepted>;
    moveSlot(effectId:string,index:number):Promise<Accepted>;
    remove(effectId:string):Promise<Accepted>;
    setPrimary(effectId:string,parameter:number,normalized:number):Promise<Accepted>;
    resetPrimary(effectId:string,parameter:number):Promise<Accepted>;
    setBypasses(items:{effectId:string;bypass:boolean}[]):Promise<Accepted>;
    setBypass(id:string,bypass:boolean,options?:LinkOptions):Promise<Effect>;
    setWet(id:string,wet:number):Promise<Effect>;
    setOffline(id:string,offline:boolean):Promise<Effect>;
    onParameters(id:string,listener:(updates:Array<{instance:number;parameters:EffectParameter[]|null}>)=>void,options?:{frequencyHz?:number}):Promise<()=>Promise<void>>;
    getParameters(id:string):Promise<EffectParameter[]>;
    getParameter(id:string,parameter:number):Promise<EffectParameter>;
    setParameter(id:string,parameter:number,normalized:number):Promise<EffectParameter>;
  }>;
  constructor(options?:{url?:string;appName?:string;storage?:CredentialStore;WebSocket?:typeof WebSocket;reconnect?:boolean});
  readonly state:'disconnected'|'connecting'|'authorization-pending'|'connected'; readonly instanceId?:string;
  on(event:string,callback:(data:any)=>void):()=>void;
  connect():Promise<this>; disconnect():Promise<void>; forgetAuthorization():Promise<void>;
  request<T=unknown>(method:'GET'|'POST'|'PATCH'|'DELETE',path:string,body?:unknown):Promise<T>;
  getInfo():Promise<{api_version:string;instance_id:string;version:string}>;
  getDevices():Promise<{inputs:unknown[];outputs:unknown[];current:unknown}>;
  getStatus():Promise<{running:boolean;sample_rate:number;buffer_frames:number;latency_ms:number;xruns:number}>;
  getChannels():Promise<Channel[]>;getChannel(id:string):Promise<Channel>;
  getPan(id:string):Promise<PanState>;
  setPan(id:string,degrees:number):Promise<Channel>;
  setPanRotation(id:string,seconds:PanRotation):Promise<Channel>;
  updateChannel(id:string,body:ChannelUpdate,options?:LinkOptions):Promise<Channel>;
  getEffects(channelId:string):Promise<Effect[]>;updateEffect(id:string,body:{bypass?:boolean;offline?:boolean;wet?:number},options?:LinkOptions):Promise<Effect>;
  getSolo():Promise<SoloState>; setSolo(channel:string,on:boolean,options?:LinkOptions):Promise<SoloState>;
  setSoloSafe(channel:string,safe:boolean):Promise<SoloState>; clearSolo():Promise<SoloState>;
  getRecording():Promise<RecordingSnapshot>; getRecordingSettings():Promise<RecordingSettings>;
  updateRecordingSettings(settings:Partial<RecordingSettings>):Promise<RecordingSettings>;
  getChannelRecording(index:number):Promise<RecordingState>;
  setChannelRecording(index:number,active:boolean,options?:LinkOptions):Promise<RecordingState>;
  getParameters(effectId:string):Promise<Parameter[]>;setParameter(effectId:string,parameterId:string,normalized:number):Promise<Parameter>;
  subscribe<T=unknown>(resource:string,options:{frequencyHz?:number;loudness?:boolean},callback:(data:T,event:ApiEvent<T>)=>void):Promise<Subscription>;
}
