# 声核本地 API

公开本地接口使用 JSON WebSocket，采用 REST 资源风格的请求方法与路径。完整接口说明、可操作演示及固定版本 SDK 位于 [官网 API 页面](https://audcore.utae.cn/api/)。

## 连接与授权

在声核「设置 → API 连接管理」开启本地 API，复制连接地址。主实例默认 `ws://127.0.0.1:38533/api/v1`，多开实例使用独立端口。

连接首条消息：

```json
{"id":"1","method":"POST","path":"/connections","body":{"app_name":"我的控制面板"}}
```

首次申请返回 202，用户在声核客户端允许后，收到 `authorized` 事件与应用凭证。以后在 `body.token` 中提交该凭证，验证成功返回 200。等待允许期间不能读取或控制。网页凭证绑定实际 Origin；应用名称只用于展示。拒绝、撤销或关闭 API 后停止访问。

## 声向

完整声向控制需要声核 v0.0.4506 或更高版本。SDK 1.2.0 提供以下便捷方法。直接使用 WebSocket 时，请将示例路径中的 mic 换成通道列表返回的字符串 ID。

```json
{"id":"17","method":"PATCH","path":"/channels/mic","body":{"pan":45,"pan_rotation":-4}}
```

`GET /channels/{id}` 返回当前角度和转速。订阅推送参数变化，旋转时不逐帧推送。用 `PATCH /channels/{id}` 同时写入两个字段可从指定角度开始旋转。只写转速会保持当前方向。单声道发送到单声道时忽略声向。

```js
const current = await client.getPan(id);
await client.setPan(id, 45);
await client.setPanRotation(id, -4);
await client.setPanRotation(id, 0); // 停在当前位置
await client.setPan(id, 0); // 停转并归正
await client.updateChannel(id, { pan: 45, pan_rotation: 8 });
```

## 与皮肤共用的控制方法

SDK 1.5.0 提供 `client.channel` 和 `client.effect`。在支持单次跳过联动的宿主上，末尾传 `{ skipLink: true }` 只改变当前目标，保留输入互斥和分组。传 false 或省略后继续按原规则联动。原始 WebSocket 在 PATCH 请求体中传布尔值 `skip_link`，不写入工程。

| SDK 方法 | 请求路径 | 请求字段 |
| --- | --- | --- |
| `channel.setGain(id, db, options)` | `/channels/{id}` | gain_db |
| `channel.setMute(id, muted, options)` | `/channels/{id}` | mute |
| `channel.setFxBypass(id, bypass, options)` | `/channels/{id}` | fx_bypass |
| `channel.setSolo(id, solo, options)` | `/solo` | channel、on |
| `channel.setRecording(index, recording, options)` | `/recording/channels/{index}` | active |
| `effect.setBypass(effectId, bypass, options)` | `/effects/{id}` | bypass |

```js
await client.channel.setGain(channel.id, -6, { skipLink: true });
await client.channel.setGain(channel.id, -3); // 正常联动
const params = await client.effect.getParameters(effectId);
const p = params.find(item => item.writable);
if (p) {
  const current = await client.effect.getParameter(effectId, p.id);
  console.log(current.title, current.display ?? current.normalized);
  await client.effect.setParameter(effectId, p.id, 0.5);
}
const stop = await client.effect.onParameters(effectId, updates => console.log(updates));
// 结束监听时调用 await stop()
```

通道使用 `getChannels()` 返回的字符串 id，录音使用该通道的数字 index。效果器使用 `getEffects()` 返回的字符串 id。新接口的参数与皮肤一致，使用数字 id、title、shortTitle、units、normalized、plain、display、names、writable、defaultNormalized 和 stepCount。参数列表不含隐藏参数。监听时返回 `[{ instance, parameters }]`，删除实例时 parameters 为 null。宿主只推送归一化值时，旧显示文字和实际值会清空。旧版顶层 `client.getParameters()` 和 `client.setParameter()` 保留字符串参数 ID 与原字段。

其余同名方法包括 `channel.getPan`、`setPan`、`setPanRotation`、`setPhase`、`setSoloSafe`、`setAlignRight` 和 `effect.setWet`、`setOffline`。旧版 `updateChannel`、`updateEffect`、`setSolo`、`setChannelRecording` 也可以在原参数末尾传入相同的联动选项。

### 共同控制接口

网页皮肤用 `window.audcore`，独立面板用已连接的 SDK 1.5.0 `client`。下面统一写成 `api`。原生皮肤通过现有 C ABI 发送同名 `method` 和对象 `params`。调用前请确认宿主支持对应方法，旧版宿主可能返回不支持或 404。

| 场景 | 方法或参数 | 约定 |
| --- | --- | --- |
| 宿主联动 | `linking.getGroup(id)`、`setGroup(id, group, controls?)` | 返回 `{group,controls,recordingGroup}`。组名为一个字母加数字，如 A1。传 null 退出组。只更新提供的布尔开关，组内成员共用配置 |
| 联动开关 | `{mute,gain,fx,slots,solo}` | 依次为静音、音量、效果链旁通、效果器插槽联动和独奏。加入启用静音联动的组时跟随组内静音状态 |
| 录音分组 | `linking.setRecordingGroup(id, group)` | A 到 E，传 null 退出。与普通联动组分开设置 |
| 通道 | `channel.clearSolo()`、`setChannelMode(id, mode)`、`getSendTargets(id)` | mode 为 0、1 或 2。发送目标返回 `[{targetId,dest}]`，将 targetId 原样交给 `channel.addSend` |
| 效果器 | `effect.getCatalog()`、`effect.add(id, entry)` | 从当前可用目录选择一条完整记录传给 add。目录变化后需重新选择，不能传任意文件路径 |
| 主参数 | `effect.getPrimary(...)`、`setPrimary(..., parameter, normalized)`、`resetPrimary(..., parameter)` | 没有映射返回 null。映射包含 id、label、normalized、default_normalized、minimum、maximum、step、skew、inverted、units。写入时传刚读到的数字 id 和 0 到 1 的值 |
| 录音 | `recording.getSettings()`、`updateSettings({directory,format})` | 可只传一项。目录用绝对路径。格式为 wav_pcm24、caf_pcm16、caf_pcm24、caf_f32、flac_pcm24 或 opus |
| 播放 | `transport.getPlaying()`、`setPlaying(playing)` | 读取布尔值，同步全局播放器的播放或暂停 |
| 历史 | `history.getState()`、`beginEdit()`、`endEdit()`、`undo()`、`redo()` | 读取 undo、redo 计数和 undo_label、redo_label。连续调节在开始时 beginEdit，在 finally 中 endEdit |
| 音频引擎 | `audio.getStatus()`、`getDevices()`、`selectDevice(deviceId)`、`start()`、`stop()` | 状态字段为 running、sampleRate、bufferFrames、latencyMs、xruns。设备列表含 inputs、outputs 及当前 backend、input、output。传设备 id 或 `system:wasapi`，切换可能中断声音 |
| 音频设置 | `audio.setSampleRate(rate)`、`setBufferFrames(frames)`、`setTestTone(on, hz = 440)` | 采样率单位 Hz，缓冲单位为帧。实际支持范围取决于设备。测试音 20 到 20000 Hz，用 false 停止 |
| 效果器扫描 | `plugins.getScanDirs()`、`setScanDirs(dirs)`、`rescan(full = false)` | dirs 是完整的本机绝对目录数组，空数组清空自定义目录。改目录后按需扫描，默认增量，显式传 true 才完整扫描 |
| 工程和宿主 | `document.new()`、`open()`、`save()`、`app.showConsole()`、`showSettings()`、`quit()`、`restart()` | 使用宿主正常的文件对话框、保存和退出流程。关闭控制台用 `window.close()` |

由宿主排队执行的命令返回 `{accepted:true}`，表示已受理。实际变化以状态通知为准。设备切换、工程操作、扫描和进程退出可能异步完成或被用户取消。只在用户明确操作时执行这些命令。退出或重启时连接可能先于应答关闭。

```js
// 两端均可用。id 来自自己的通道快照。
const before = await api.linking.getGroup(id)
await api.linking.setGroup(id, "A1", { gain: true })
await api.channel.setGain(id, -6, { skipLink: true })
await api.linking.setRecordingGroup(id, "B")
const settings = await api.recording.getSettings()
```

`skipLink` 只对本次写入有效。Ctrl 按下时传 true，释放后省略。输入互斥仍生效。修改某个效果器的内部参数直接使用 `effect.setParameter`。

### MIDI 输入与定向释放

- 用 `channel.getMidiInputs(id)` 读取当前通道。返回 `devices`、`midiInput`、`open` 和 `sends`。每台设备包含 `id`、`name`、`stable`。优先保存 stable 为 true 的设备 ID。旧驱动只能按唯一名称匹配时 stable 为 false，无法区分的同名端口不列入可选项。设备离线仍保留原绑定。
- 插件输出和设备共用列表。插件端口额外返回 `kind: "plugin"`、`effectUuid`（工程内效果器 UUID）、`bus`（从 0 开始的事件总线编号）。使用返回的 `id` 绑定，不按名称匹配。全局列表包含全部端口，`getMidiInputs(id)` 排除目标自身和会引起反馈的端口。
- 例如 `const port = (await api.channel.getMidiInputs(target)).devices.find(d => d.kind === "plugin" && d.effectUuid === uuid && d.bus === 0)`。找到后调用 `await api.channel.setMidiInput(target, port.id, 4)`，只接收该端口的第 4 声道。原通道及其普通发送继续传递原始 MIDI，隔离进程也支持此用法。
- 用 `channel.setMidiInput(id, deviceId, channel = null)` 绑定设备。channel 传 1 到 16，null 接收全部声道。绑定会替换音频输入，传 null 作为 deviceId 只解除 MIDI 绑定。返回宿主应用后的 `{midiInput, open}`。midiInput 为 `{device, channel?}` 或 null，open 说明音频运行且端口已打开。普通通道快照中的字段名为 `midi_input`。
- sends 只列出发往其他通道的发送。每条包含 `{index, sendId, target, enabled, expected}`。sendId 对应工程发送的 id，调整顺序或开关后保持不变。用当前 index 和 expected 调用 `channel.setSendEnabled(id, index, enabled, expected)`。身份失配时重新读取，不能沿用旧序号重试。
- 用 `channel.releaseMidi(id, deviceId, target, sendId)` 释放指定来源在该目标上的音符与延音。释放源通道自身时传 `target = id`，省略 sendId。返回 `{queued:true}` 表示已交给音频端。设备、发送或目标不匹配时调用失败。多个来源共享目标时，宿主分别管理延音，相同音高等最后一个来源释放才停。
- 皮肤用数字通道 ID，可在最后一个位置传 expectedChannel，设备变化见 `state.midiDevices.inputs`。独立面板用字符串通道 ID，可读取或订阅 `/midi/inputs`。原始命令参数按上述同名字段传入。旧宿主不支持时请提示更新。

```js
// source、deviceId 和 target 均来自用户选择，不能把设备名当作 ID。
const result = await api.channel.setMidiInput(source, deviceId, 2)
const state = await api.channel.getMidiInputs(source)
const route = state.sends.find(item => item.target === target)
if (result.open && state.midiInput?.device === deviceId && route) {
  await api.channel.releaseMidi(source, deviceId, target, route.sendId)
}
```


### 独立 SDK 与原始请求

本机授权应用可向 `/commands` 发送 POST。请求体包含 `method` 和 `params`，无参数时传空对象。字段采用上表的参数名，录音设置和窗口矩形直接展开到 params。此接口只允许已列出的命令，受限远程遥控连接不能使用。授权会允许控制音频、保存工程、调整扫描目录以及退出声核，请只授权可信应用。

```json
{"id":"42","method":"POST","path":"/commands","body":{"method":"linking.setGroup","params":{"id":"mic","group":"A1","controls":{"gain":true}}}}
```

```js
const slots = await client.getEffects(channelId)
const effectId = slots[0].id
const primary = await client.effect.getPrimary(effectId)
if (primary) await client.effect.resetPrimary(effectId, primary.id)
await client.effect.copyTo(effectId, targetChannelId, 0)
const stop = await client.meters.subscribe(frames => console.log(frames), {loudness:true})
await client.meters.setLoudness(false)
await stop()
```

- 通道用字符串 id，效果器用字符串 effectId。复制的 target 是目标通道 id，index 为从 0 开始的插入位置。原有 `channel.setRecording` 仍使用通道 index。
- 通道结构支持 `channel.add(mode)`、`addNode(kind,index,binding)`、`remove(id)`、`setName(id,name)`、`setInput(id,index)`、`setHidden(id,hidden)`、`showHidden()` 和 `setOrder(ids)`。新建 mode 用 null、0、1。输入 index 传 null 解除。节点 kind 用 input 或 output，binding 为当前端点的 `[channel_offset,device,graph.backend,primary_device]`。通过 GET /graph 读取隐藏通道和端点。
- 发送电平范围为 −60 到 6 dB，按 0.1 dB 取整。开启推子上限时最高为 0 dB。
- 发送支持 `channel.addSend(id,targetId)`、`setSendLevel(id,index,db)`、`setSendEnabled(id,index,enabled)`、`setSendTap(id,index,tap)`、`removeSend(id,index)`、`removeSends(routes)` 和 `moveSend(id,from,to,expected)`。移动需传当前完整 sends 数组作为 expected。批量移除的每项含 id、index，可带 expected 路由身份。
- 效果器支持 `effect.openEditor(effectId)`、`move(effectId,index)`、`moveSlot(effectId,index)`、`remove(effectId)` 和 `copyTo(effectId,target,index)`。复制已加载实例的当前状态，目标须为不同通道。
- 批量调用 `channel.setMutes`、`setGains`、`setSolos`、`setRecordings`、`setFxBypasses` 时传数组，每项含 id 以及对应的 muted、db、solo、recording、bypass。每批 1 到 32 个不同通道，音量范围 −60 至 12 dB。`effect.setBypasses` 传 `[{effectId,bypass}]`，最多 128 项。原始 params 使用 `{items:[...]}`。按显式目标执行，拒绝重复项。
- `linking.setShortcutRules(rules)` 的 channelMutes 和 effectBypasses 按工程 UUID 配置，与皮肤声明式规则相同。传 null 清除。一次只允许一个授权应用启用，自管链接皮肤优先。断线后重新调用才能接管，未匹配的目标沿用宿主行为。皮肤的实时快捷键拦截由当前可见皮肤负责。
- `document.storage` 和 `local.storage` 提供 get、set、remove、keys、clear。分别随工程和本机保存，按应用授权隔离。参数分别为 key、key 和 value、key、无、无。
- GET 或订阅 `/transport` 返回 `{playing}`，`/history` 返回历史状态。订阅 /meters 时可传 loudness，已有订阅用 PATCH /subscriptions/{subscription_id} 传 `{"loudness":true}`。有数据时增加 loudness、stereo_loudness，单位 LUFS。SDK 的 setLoudness 作用于本客户端当前全部电平订阅。
- 皮肤自己的国际化、通知、拖入文件、录音保存通知令牌、实时快捷键拦截、启动交接和窗口拖动事件跟随皮肤生命周期。独立应用自行处理这些界面事件，使用 `client.subscribe` 订阅宿主资源。`client.state` 仍表示连接状态。
- `appearance.setTheme("light" | "dark")`、`appearance.setScale(scale)`、`window.setAlwaysOnTop(enabled)` 控制宿主偏好。使用默认或网页控制台时还可调用 `window.getBounds()`、`getDisplays()`、`setBounds({x,y,width,height})`、`minimize()`、`toggleMaximize()`、`performance.open()`、`effect.openBrowser(id)` 和 `menu.open…`。菜单以宿主控制台客户区坐标 `{x,y}` 定位。位置为屏幕物理像素，客户区尺寸为 96 DPI 逻辑像素。窗口不可用时请求会失败。接口签名见 [SDK 类型声明](https://audcore.utae.cn/sdk/1.5.0/audcore.d.ts)。

## 固定版本 SDK

SDK 独立版本为 **1.5.0**，API 协议版本为 **v1**。版本文件发布后保持不变；使用时固定完整版本号，不使用 latest。

```js
import { AudcoreClient } from
  'https://audcore.utae.cn/sdk/1.5.0/audcore.mjs';

const client = new AudcoreClient({ appName: '我的控制面板' });
client.on('authorization-pending', () => {
  console.log('请在声核中允许连接');
});
await client.connect();
const channels = await client.getChannels();
console.table(channels);
await client.updateChannel(channels[0].id, { mute: false });
const effects = await client.getEffects(channels[0].id);
if (effects.length) {
  const parameters = await client.getParameters(effects[0].id);
  const parameter = parameters.find(p => p.writable);
  if (parameter) await client.setParameter(effects[0].id, parameter.id, 0.5);
}
```

SDK 默认在网页来源的 IndexedDB 保存凭证，支持传入自己的异步 `storage`（`get`、`set`、`delete`）。非浏览器环境还可传入 WebSocket 实现。凭证不得写入公开源码或 URL。

## 请求与资源

请求包含 `id`、`method`、`path`、可选 `body`。响应包含同一 `id`、`status` 和 `data`。失败时 `data.error` 包含 `code` 与 `message`。支持的业务接口均要求授权。

| 方法 | 路径 | 功能 |
| --- | --- | --- |
| GET | `/info` | 运行版本、协议版本、实例标识 |
| GET | `/devices` | 设备列表、已知声道能力与当前选择 |
| GET | `/status` | 音频运行状态、采样率、缓冲、延迟 |
| GET | `/channels` | 用户通道列表，含视觉位置、对齐分组、输入及发送 |
| GET / PATCH | `/graph` | 完整音频图及带版本检查的批量结构编辑 |
| POST | `/commands` | 已授权应用的宿主控制命令 |
| GET | `/transport`、`/history` | 全局播放和撤销重做状态，可订阅 |
| PATCH | `/subscriptions/{subscription_id}` | 调整电平订阅的响度开关 |
| GET | `/plugins` | 可添加的已安装效果器目录 |
| GET / PATCH | `/channels/{id}` | 读取通道；调整 `gain_db`、`mute`、`fx_bypass`、`channel_mode`、`pan`、`pan_rotation`、`phase`、`align_right` |
| PATCH | `/channels/{id}/sends/{index}/move` | 将一条发送向上或向下移动一位 |
| GET | `/channels/{id}/effects` | 效果器列表 |
| GET / PATCH | `/effects/{id}` | 读取效果器；调整 `bypass`、`offline`、`wet` |
| GET | `/effects/{id}/parameters` | 参数列表、元数据与当前值 |
| GET / PATCH | `/effects/{id}/parameters/{parameterId}` | 读取参数；写入 `normalized` |
| GET | `/meters` | 当前通道电平 |
| GET / PATCH | `/solo` | 临时独奏与独奏保护 |
| GET | `/recording` | 录音设置与会话快照 |
| GET / PATCH | `/recording/settings` | 录音目录与格式 |
| GET / PATCH | `/recording/channels/{index}` | 通道录音状态与开始/停止 |
| POST | `/subscriptions` | 创建资源订阅 |
| DELETE | `/subscriptions/{id}` | 取消订阅 |
| DELETE | `/connections/current` | 断开并清理当前连接 |

原始协议中的通道、效果器和参数资源 ID 为字符串。SDK 1.5.0 的 `client.effect` 将参数 ID 转为数字。音量范围为 -90 至 12 dB；参数归一化值范围为 0–1。离散参数按步数取整；参数响应包含是否可写、默认值、名称、单位、当前值以及可用的实际值和显示文本。离线或未加载效果器不能读取参数。新增图编辑接口支持通道增删、效果器装卸排序及当前端点间的路由编辑。切换全局设备、启停音频和操作工程使用独立的授权命令。旧版主程序对不支持的接口可能返回 404。

参数的 `writable` 表示宿主可依据插件声明尝试写入。只读或隐藏参数返回 `false`。即使该字段为 `true`，插件仍可能拒绝某次写入，此时 `PATCH` 返回 400 `parameter_not_writable`。写回当前值也会尝试写入，结果仅代表这一次请求。

部分效果器会在下一次音频处理时应用写入。写入已接受、读回值与目标值仍不同时，`PATCH` 响应会同时返回当前的 `normalized` 和已排入队列的 `queued_normalized`。

状态码：200 成功，201 创建订阅，202 等待授权，400 无效请求或值，401 凭证失效，403 未授权，404 不存在，409 暂不可用，429 超过限制。

## 实时订阅与退出

```js
const subscription = await client.subscribe(
  '/channels', { frequencyHz: 10 },
  (data, event) => console.log(event.event, event.resource, data)
);
await subscription.unsubscribe();
await client.disconnect();
```

订阅先发送 `snapshot`，之后发送子资源的 `update`、`removed`；消息包含 `subscription_id`、`resource`、`sequence`、`data`。快照序号为 0，增量递增。创建订阅响应与初始快照可能交错，SDK 已处理这一顺序。

频率默认 10 Hz，允许 1–30 Hz，是连续变化的最大发送频率；同一资源期间合并为最新值。资源删除立即通知。列表订阅的增量是单个资源，不是每次重发整份列表。插件内部未主动报告给宿主的变化无法保证推送。

正常断开立即清理全部订阅，网络失联通过心跳最长约 45 秒清理。SDK 默认自动重连并重建订阅、重新接收快照；主动断开、拒绝或撤销后不重连。每连接最多 32 个订阅，每秒最多 120 个请求；输入消息上限 64 KiB。等待授权最多 120 秒。

## 浏览器使用

官网提供跨来源加载固定版本 SDK 的响应头。SDK 使用本机 WS 地址，浏览器若询问本地网络权限，需要用户允许。第三方网页的 CSP 也须允许连接 `ws://127.0.0.1:对应端口`。此接口面向本机工具，手机和其他电脑的远程控制另用局域网控制入口。

## 节点图、视觉顺序与输入输出

使用 `PATCH /channels/{id}/sends/{index}/move` 上移或下移一条发送。路径使用通道资源 ID 和图快照中从 0 开始的发送下标。请求传入该快照的 `revision` 及方向 `up` 或 `down`，成功后返回更新后的图快照。

```js
const current = await client.request('GET', '/graph');
await client.request('PATCH', `/channels/${channelId}/sends/${sendIndex}/move`, {
  revision: current.revision,
  direction: 'up'
});
```

第一条向上或最后一条向下返回 409 / `send_move_unavailable`。单条发送两个方向均不可移动。通道或发送不存在时返回 404，图已变更时返回 409 / `graph_conflict`。移动保留发送设置，支持撤销，并通过现有图和通道订阅发送更新。

`GET /graph` 返回 `revision`、图状态单调递增的 `sequence`、`visual_order`、`inputs`、`outputs` 和 `graph`。`revision` 是并发编辑凭据，必须原样用于下一次结构编辑，不能自行生成。图内通道、效果器和发送使用宿主原生标识；通道资源的 `id` 对应 `chain_uuid`（缺失时为内部 ID 字符串），不能与原生 `chain.id` 混用。

- `/channels` 中的 `index` 是稳定的内部 ID，不代表显示位置。`visual_index` 才是从 0 开始的视觉位置；`align_right` 表示右侧常驻区域。`visual_order` 按普通通道在前、常驻通道在后的原生显示规则列出可见通道的资源 ID。
- `inputs` / `outputs` 列出当前逻辑端点：`id`（如 `input:0`）、`pair_index`、从 0 开始的 `channel_offset`、独立 `device` 和当前全局 `primary_device`。独立设备存在时优先使用它；未选择的设备保持空值，不自动猜测第一张声卡。虚拟输入和录音端点由 `virtual_input` / `virtual_recording` 单独表示。
- `graph.input_pairs` / `output_pairs` 的数组下标是逻辑端点 ID，数组值是声道偏移。`input_devices` / `output_devices` 是独立设备绑定，不能把两个不同设备的相同声道偏移当作同一端点。
- `graph.chains[].inputs` 引用输入端点，`rack` 数组是实际效果顺序。`sends` 给出输出、目标通道或侧链实例，保留启用状态、增益和取样点。隐藏辅助通道仍在完整图中，编辑器应保留它们。
- 新效果器从 `/plugins` 目录选择，提交准确的 `path`、`cid`、`fuid` 及新的安全整数 `instance`。不接受任意文件路径；虚拟跳线组件不在普通添加目录中。

结构编辑使用固定 SDK 的通用请求方法，不更改已发布的 SDK 1.0.0 文件：

```js
const current = await client.request('GET', '/graph');
await client.request('PATCH', '/graph', {
  revision: current.revision,
  edits: [{
    op: 'set', target: { kind: 'chain', chain: 0 },
    fields: { inputs: [0] }
  }]
});
```

支持操作：`add_chain`（先新增空通道）、`remove_chain`、`order_chains`（全部原生通道 ID 各出现一次）、`set_rack`、`set_sends`，以及通道的 `name` / `inputs` 字段。一个批次可先新增空通道，再配置效果链和路由。最多 512 项操作，仍受输入消息 64 KiB 限制。隐藏通道不可修改，重复实例、无效端点及反馈回路拒绝；删除节点须在同一批次清理引用。音量、静音、旁通和参数继续使用原有专用接口。

结构操作在音频运行时执行并进入原生撤销历史；验证失败不会应用，加载失败会尝试恢复原图与已保存参数。恢复失败会明确返回 `recovery_failed`，不得将其显示为编辑成功。版本冲突返回 409 / `graph_conflict`，客户端以推送后的最新图为准重新操作，不自动覆盖其他窗口的修改。

订阅 `/graph` 后先收到完整快照；之后的增量含 `base_revision`、`revision`、图状态 `sequence`、`visual_order` 和 `edits`。节流周期内的多个增量以 `changes` 数组按顺序聚合，必须逐项应用，不得只保留最后一个。结构积压达 128 项时提前发送以限制队列体积。已由请求响应确认的旧增量按图状态 `sequence` 跳过；该值与外层订阅消息的 `sequence` 不同。重连后重新接收快照。可订阅 `/plugins` 接收目录变更。


## 独立调音台的临时独奏

新增本地资源 `/solo`（需配套更新版主程序），支持 GET、PATCH 与订阅。状态为 `selected`、`safe`、`excluded` 三组原生通道编号；使用 `/channels` 的 `index` 对应，不能用视觉位置代替。订阅先发送完整快照，之后原生控制台或 API 修改独奏时主动推送新状态。

`PATCH /solo` 接受 `{"channel":"通道资源ID","on":true}` 加入独奏、`on:false` 取消该通道，或 `{"clear":true}` 清除全部独奏。`channel` 使用 `/channels` 的字符串 `id`；请求不能混合其他字段，隐藏通道或无效 ID 被拒绝。`{"channel":"通道资源ID","safe":true}` 设置独奏保护，`safe:false` 取消保护；不能与 `on` 或 `clear` 混用。清除独奏保留独奏保护，保护与选择均与原生控制台同步。

独奏属于临时监听状态，不改变保存的静音、音量、路由与撤销历史。断开控制器不擅自清除其他控制台的独奏；可用“取消独奏”明确清除。该资源不开放给受限局域网控制接口。旧版返回资源不存在，客户端应禁用独奏，不能通过批量写静音模拟。


## 通道控制、干湿比与录音（2026-10-21）

这些扩展需要配套新版主程序；SDK 从 1.1.0 起提供录音、独奏便捷方法和对应类型，已发布的 1.0.0 保持不变，也可继续通过 `request()` 调用。协议仍为 v1，旧主程序可能返回 400 或 404。

`GET /channels`、详情及推送新增 `fx_bypass`、`channel_mode`、`phase`；未配置时返回 false、0、0。`PATCH /channels/{id}` 允许一次提交多个字段，先完整校验再应用：

| 字段 | 值与含义 |
| --- | --- |
| `fx_bypass` | 布尔值；true 旁通整个通道 FX，保留每个效果器自己的旁通状态和延迟对齐；托管跳线不受影响 |
| `channel_mode` | 整数 0=立体声、1=左单声道、2=右单声道；运行中互切单/双声道会重新适配效果器，失败尝试恢复原配置 |
| `pan` | 当前声向，−180 至 180 度。单独设置角度会停止旋转，设为 0 即归正 |
| `pan_rotation` | 旋转周期，整数秒，可选 ±1、±2、±4、±8、±16。负数反向，0 保持当前角度。跟随全局播放和暂停 |
| `phase` | -180 至 180 的有限数值，单位为度 |
| `align_right` | 布尔值；设置右侧常驻，响应与推送同步更新 visual_index、visual_order |

原有 `gain_db`（-90 至 12）和 `mute` 仍可一同提交。停止音频时修改这些字段不会主动启动音频。声道模式改变会按原生规则停止并保存该通道的录音；改变格式后需明确重新开始录音。

`GET /effects/{id}`、效果器列表及推送包含 `wet` 和 `offline`。`wet` 为宿主干湿比 0–1，旧工程默认 1。`offline` 是工程保存的布尔值，旧工程默认 false，兼容字段 `available` 等于 `!offline`。

效果器详情 `/effects/{id}` 与通道效果器列表 `/channels/{id}/effects` 都返回只读布尔值 `missing`。这两个资源的订阅会推送加载失败与恢复，首次订阅也会收到当前状态。`missing: true` 对应皮肤 API 的 `missingEffects[instance] === true`，包括插件缺失、被隔离、加载或初始化失败。手动离线时 `offline` 为 true，`missing` 为 false。

新版在这两个资源和订阅中增加只读字段 `missing_reason`。例如，旧工程的效果器设置恢复失败时，实例返回 `{"offline":false,"missing":true,"missing_reason":"restore_state"}`。恢复成功或手动离线时该字段为 `null`。连接旧版时字段可能不存在，请保留对 `missing` 的判断。

| missing_reason | 含义 |
| --- | --- |
| `not_found` | 找不到匹配的插件文件或类别 |
| `quarantined` | 插件已隔离 |
| `load_plugin` | 加载插件或创建实例失败 |
| `prepare_plugin` | 初始化或适配音频格式失败 |
| `restore_state` | 恢复已保存的设置失败 |
| `wake_plugin` | 唤醒效果器失败 |
| `version_mismatch` | 虚拟设备插件版本不匹配 |
| `bind_device` | 绑定虚拟设备端点失败 |
| `migration` | 迁移旧效果器失败 |

用 `PATCH /effects/{id}` 提交 `wet`、`bypass` 或 `offline`，可一次提交多个字段。设置 `offline: true` 将选中的效果器离线并保留状态，设为 false 请求恢复。离线状态只作用于这个实例。停止音频时，修改离线状态只更新工程。干湿比调整使用宿主混合。通道 FX 总旁通仍控制整个通道的效果。

```js
await client.updateChannel(channel.id, { fx_bypass: true, phase: 180, align_right: true });
await client.updateEffect(effect.id, { wet: 0.35 });
await client.updateEffect(effect.id, { offline: true });
await client.setSoloSafe(channel.id, true);
```

### 录音资源

| 方法 | 路径 | 数据 |
| --- | --- | --- |
| GET | `/recording` | `{settings:{directory,format}, channels:[录音状态]}`，channels 仅含已有录音会话 |
| GET / PATCH | `/recording/settings` | `{directory,format}`；PATCH 可只提交其中一个字段 |
| GET / PATCH | `/recording/channels/{index}` | GET 读取状态；PATCH 使用 `{active:true}` 开始或 `{active:false}` 停止 |

此处 **index 使用 `/channels` 的整数 `index`**，不是字符串资源 id，也不是视觉位置；隐藏或不存在的通道拒绝访问。尚未录制的通道返回空闲状态。状态字段为 `{chain, active, stopping, path, error}`，chain 同样是原生整数编号。

目录必须为绝对路径；格式沿用原生录音支持的 `caf_pcm16`、`caf_pcm24`、`caf_f32`、`wav_pcm24`、`flac_pcm24`、`opus`。设置修改持久保存，只影响之后开始的录音。开始前音频必须已运行；重复开始、仍在保存或文件不可写时返回 409 / `recording_unavailable`，不宣告开始成功。停止请求通常先返回 `active:true, stopping:true`，后台完成保存后主动推送 `active:false, stopping:false`；收到完成状态后再使用文件。失败信息在 `error` 中，重新订阅可恢复已保存文件和完成错误。

订阅 `/recording` 先获得整体快照，随后按 `/recording/settings`、`/recording/channels/{index}` 推送变化；也可只订阅其中一个资源。原生界面发起的录音和设置操作走同一推送流程。连续变化仍按订阅频率合并为最新状态，不需要轮询。断开 API 不会擅自停止录音，录音不进入通道编辑撤销历史。录音接口不提供文件读取、删除或打开系统目录操作。

```js
const sub = await client.subscribe('/recording', { frequencyHz: 10 }, (data, event) => {
  console.log(event.resource, data);
});
await client.updateRecordingSettings({ format: 'wav_pcm24' });
await client.setChannelRecording(channel.index, true);
await client.setChannelRecording(channel.index, false);
```

上述扩展面向已授权本地 API。受限局域网控制继续只允许通道音量与静音，不能修改 FX、格式、相位、常驻、独奏保护或录音。
