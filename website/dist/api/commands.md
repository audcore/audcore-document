# 声核本地 API · SDK 1.5.0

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
