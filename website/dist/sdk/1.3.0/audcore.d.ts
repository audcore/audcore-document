export declare const SDK_VERSION: '1.3.0';
export type PanRotation = -16|-8|-4|-2|-1|0|1|2|4|8|16;
export interface PanState { pan:number; pan_rotation:PanRotation }
export interface Channel extends PanState { id:string; index:number; name:string; gain_db:number; mute:boolean; color:string|null; display_name:string; hidden:boolean; visual_index:number|null; align_right:boolean; fx_bypass:boolean; channel_mode:0|1|2; phase:number; inputs:number[]; virtual_input?:string|null; sends:unknown[] }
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
export declare class AudcoreClient {
  readonly channel: Readonly<{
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
  subscribe<T=unknown>(resource:string,options:{frequencyHz?:number},callback:(data:T,event:ApiEvent<T>)=>void):Promise<Subscription>;
}
