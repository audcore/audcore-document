# 原生进程内皮肤开发说明

原生皮肤是与声核同架构的可信进程内 Windows DLL，统一使用 `.skin.audcore` 扩展名，由宿主按文件头识别。接口仍在实验阶段，使用前检查版本和结构大小。

## 原生 C ABI

准确结构、调用约定及版本检查以 `audcore_skin.h` 为准；生命周期见本节，头文件可从上方链接下载。这是可信进程内接口，皮肤崩溃或恶意代码可影响整个程序。

| 方向 | 接口 | 作用 |
| --- | --- | --- |
| 宿主 → 皮肤 | `audcore_skin_get_descriptor(requested_major)` | 获取描述符，协商主版本 |
| 宿主 → 皮肤 | `create(host)`、`show(instance)`、`hide(instance)`、`destroy(instance)` | 管理实例及显示生命周期 |
| 皮肤 → 宿主 | `register_window(ctx, hwnd, spec)` / `unregister_window(ctx, hwnd)` | 登记 / 注销窗口与尺寸规则 |
| 皮肤 → 宿主 | `command(ctx, request_id, request)` | 发送 UTF-8 JSON 命令；返回成功仅表示接收，最终结果通过响应事件返回 |
| 皮肤 → 宿主 | `subscribe(ctx, callback, user, subscription)` / `unsubscribe(ctx, subscription)` | 接收或停止事件；成功订阅先收到快照 |
| 皮肤 → 宿主 | `request_snapshot(ctx, subscription)` | 修订缺口后请求快照 |

事件类型为 `SNAPSHOT`、`DELTA`、`TRANSIENT`、`RESPONSE`、`ERROR`；事件含 `revision`、`request_id`、`status` 和 UTF-8 负载。字节与回调事件只在调用期间有效，需保留时复制。描述符还声明亮暗主题和缩放范围，窗口规则声明默认、最小、最大客户区尺寸与是否允许调整大小 / 最大化。桌面坐标为物理像素，客户区尺寸为逻辑像素。

原生命令使用与适配器一致的命令名及 JSON 参数；例如 `menu.openChannel`、`effect.openBrowser`、`window.close`，不将网页 JavaScript 调用签名当成 C ABI。原生菜单锚点为 `anchor: {x, y, space: "screen-physical"}`，可以为负坐标。原生皮肤自行接收 OLE 拖放时，可通过 `host.openDroppedFile` 交给宿主处理受支持的单个皮肤包或工程文件；此路径接口不开放给网页。网页示例传入客户区 CSS 像素 `anchor: {x, y}`（例如 `event.clientX`、`event.clientY`）。

所有界面调用与回调在非音频线程执行；窗口操作遵守宿主 UI 线程要求。关闭时先停止操作、取消订阅并清理窗口，再销毁实例和卸载模块。宿主统一处理隐藏、休眠、订阅释放和恢复。


## 标准命令与状态

原生命令通过 `command` 发送，命令名称及参数语义可参考 [网页皮肤接口清单](https://audcore.utae.cn/skin-dev/web.md)，但 JSON 参数与网页函数签名并非 C ABI，需按宿主协议构造；原生菜单锚点使用屏幕物理坐标。不要假定所有网页便利方法均可直接用于原生。

发送 `{"method":"effect.setOffline","params":{"id":1,"instance":42,"offline":true}}` 可将单个效果器离线。参数可附带 `expectedEffect`。恢复时传入 `false`，从订阅读取 `rack[].offline`。

### 声向

从声核 v0.0.4506 起，使用标准请求 `channel.getPan`、`channel.setPan` 和 `channel.setPanRotation`。参数包含数值通道 `id`，可附带 `expectedChannel` 校验身份。读取返回当前角度 `pan` 和转速 `pan_rotation`。订阅中的 `pan` 为播放零点的基准角度，空值按 0 处理。旋转跟随全局播放和暂停，不逐帧推送。

- `channel.setPan` 传 `degrees`（−180 至 180），固定方向并停转。0 为归正。
- `channel.setPanRotation` 传 `seconds`（±1、±2、±4、±8、±16 秒），负数反向，0 停在当前位置。

### 单次跳过联动

在 `channel.setGain`、`channel.setMute`、`channel.setSolo`、`channel.setFxBypass`、`effect.setBypass` 或 `channel.setRecording` 的 params 中传布尔值 `skipLink`。例如 `{"method":"channel.setGain","params":{"id":1,"db":-6,"skipLink":true}}` 只调整当前通道。省略或传 false 沿用原有联动。保留输入互斥与分组，不需要接管宿主链接。

### 效果器参数

收到状态快照后，无需开启参数订阅即可发送以下命令。结果通过同一请求 ID 的响应事件返回，字段与下方推送一致。可在 params 中加入 `expectedEffect` 校验身份。离线、未加载或身份已变化时返回错误。

- `{"method":"effect.getParameters","params":{"id":1,"instance":42}}` 返回参数数组。
- `{"method":"effect.getParameter","params":{"id":1,"instance":42,"parameter":0}}` 返回指定参数 ID 的单项。

从声核 v0.0.4499 起，原生皮肤可按需订阅并调节已加载效果器的参数（支持隐藏通道，可撤销和重做）：

- 发送 `{"method":"effect.setParameterSubscription","params":{"enabled":true}}` 启用参数订阅，传 `false` 停止。
- 参数推送在原生事件的 JSON 负载中以 `type: "effectParameters"` 标识，`updates` 数组与网页皮肤一致，每项包含 `channel`、`instance`、`expectedEffect` 和 `parameters`（含 `id`、`title`、`shortTitle`、`units`、`normalized`、`plain`、`display`、`names`、`writable`、`defaultNormalized`、`stepCount`）。
- 发送 `{"method":"effect.setParameter","params":{"id":1,"instance":42,"parameter":0,"normalized":0.5,"expectedEffect":{...}}}` 按参数 ID 写入 0 到 1 的归一化值。响应中的 `normalized` 为宿主当前读到的值，`queued_normalized` 表示已接受、等待效果器确认的值。参数变化以宿主推送为准，与效果器窗口及本地 WebSocket API 同步。

### 自有链接与多通道批量接口

原生 ABI 0.3 在 `audcore_skin_descriptor` 尾部追加了 `uint32_t capabilities` 字段（ABI 0.1/0.2 模块缺省为 `0`，保持宿主原有链接逻辑不变）：

- `AUDCORE_SKIN_CAP_CUSTOM_CHANNEL_LINK`（`1u`）：声明自有通道链接，关闭宿主原有通道链接展开（保留输入互斥），禁用 `effect.moveSlot`、`menu.openLink`、`menu.openLinkSettings`，并开放以下批量 JSON 命令：
  - `channel.setMutes`、`channel.setGains`、`channel.setSolos`、`channel.setFxBypasses`、`effect.setBypasses`（参数均为 `{"items":[...]}`，字段与网页版一致）
  - `linking.setShortcutInterception`（`{"enabled":true|false}`）：启用后，皮肤可见期间全局通道静音/效果器旁通快捷键以 `AUDCORE_SKIN_EVENT_TRANSIENT` 推送 `{"version":1,"type":"shortcut","action":"channel_mute"|"effect_bypass","id":...,"instance":...}`
  - `linking.setShortcutRules`（`{"rules":{...}|null}`）：同步声明式快捷键联动表，供皮肤隐藏、销毁或托盘静默启动时由宿主直接执行
- `AUDCORE_SKIN_CAP_CUSTOM_RECORDING_LINK`（`2u`）：声明自有通道录音链接，关闭宿主 `recording_group` 展开，`menu.openRecording` 仅保留「录制时机」，并开放批量录音命令 `channel.setRecordings`（`{"items":[{"id":1,"recording":true}]}`）。

## 皮肤数据存储

从声核 v0.0.4110 起，原生皮肤通过 `host.command` 使用与网页相同的两个存储区：`document.storage` 跟随当前工程，`local.storage` 保存在本机并跨工程共用。宿主按皮肤 ID 自动隔离；每个存储区提供 `get`、`set`、`remove`、`keys`、`clear`，无需传入皮肤 ID。保存时机、限制及返回值见 [网页皮肤存储说明](https://audcore.utae.cn/skin-dev/web.md#皮肤数据存储)。

先通过 `subscribe` 注册事件回调，再发送 UTF-8 JSON 命令。例如（`request_id` 应为当前未完成请求中唯一的编号）：

```c
const char request[] = "{\"method\":\"document.storage.set\","
                       "\"params\":{\"key\":\"layout\",\"value\":{\"columns\":3}}}";
audcore_skin_bytes bytes = { (const uint8_t *)request, sizeof(request) - 1 };
int32_t accepted = host.command(host.ctx, 42, bytes);
// accepted 为 0 只表示已接收；等待 request_id 为 42 的 RESPONSE。
```

其他请求格式：

```json
{"method":"document.storage.get","params":{"key":"layout"}}
{"method":"local.storage.set","params":{"key":"showMeters","value":true}}
{"method":"local.storage.remove","params":{"key":"showMeters"}}
{"method":"local.storage.keys","params":{}}
{"method":"local.storage.clear","params":{}}
```

回调中按 `AUDCORE_SKIN_EVENT_RESPONSE` 和 `request_id` 匹配结果：`status == 0` 表示成功，`payload` 是 UTF-8 JSON 结果；非零表示失败，负载为错误信息。回调返回后负载不再有效，需要保留时必须复制。请求被接收不代表数据已保存；皮肤隐藏或销毁时应停止发起请求并取消订阅。实际 JSON 应使用可靠的序列化器转义，避免直接拼接用户输入。

## 共同控制接口

下文中的 JavaScript 仅用于说明参数顺序。原生调用请参照本节末尾的 JSON 示例。网页皮肤用 `window.audcore`，独立面板用已连接的 SDK 1.5.0 `client`。下面统一写成 `api`。原生皮肤通过现有 C ABI 发送同名 `method` 和对象 `params`。调用前请确认宿主支持对应方法，旧版宿主可能返回不支持或 404。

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

皮肤的 id 是数字通道 ID。带通道目标的新方法可以在末尾传 expectedChannel。读取主参数使用 `effect.getPrimary(id, instance, expectedEffect?)`。主参数写入、重置、实例复制与参数列表查询继续沿用皮肤原来的身份校验。皮肤在清单中接管通道或录音联动后，对应宿主分组写入会被拒绝。批量命令仍遵守清单声明。

```js
const api = window.audcore
const primary = await api.effect.getPrimary(id, instance, expectedEffect)
if (primary) await api.effect.resetPrimary(id, instance, primary.id, expectedEffect)
const entries = await api.effect.getCatalog()
if (entries.length) await api.effect.add(id, entries[0], expectedChannel)
```

原生请求示例

```jsonl
{"method":"effect.getPrimary","params":{"id":3,"instance":8}}
{"method":"linking.setGroup","params":{"id":3,"group":"A1","controls":{"mute":true}}}
{"method":"recording.updateSettings","params":{"format":"wav_pcm24"}}
{"method":"plugins.rescan","params":{"full":false}}
```

每行是独立请求。原生调用无参数时使用空对象，测试音传 on 和 hz，扫描传 full。设备与工程状态由宿主订阅更新，不要轮询。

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


## 头文件

下载 [audcore_skin.h](https://audcore.utae.cn/skin-dev/audcore_skin.h)，或 [在线查看接口声明](https://audcore.utae.cn/skin-dev/native-abi.md)。
