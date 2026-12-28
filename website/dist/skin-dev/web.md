# 网页皮肤开发说明

网页皮肤运行在声核的 WebView2，接口仍在开发中。无需开启本地 WebSocket API。

## 快速开始

网页皮肤是 ZIP 文件，包根目录放 `manifest.json`，扩展名使用 `.skin.audcore`。通过声核的打开文件入口安装并在设置中应用。

```json
{
  "id": "example.my-skin",
  "name": "我的皮肤",
  "author": "作者",
  "version": "1.0.0",
  "api": { "major": 1, "minor": 0 },
  "entry": "index.html",
  "window": { "default": [720, 480], "min": [320, 240], "max": null, "resizable": true, "maximizable": true },
  "themes": ["dark", "light"],
  "scale": { "min": 0.75, "max": 2, "default": 1 },
  "languages": ["zh", "en", "ja"],
  "linking": { "channel": false, "recording": false }
}
```

入口路径相对于包根目录；将 HTML、CSS、`.mjs` 和其他资源一同打包。Windows PowerShell 可在包目录执行 `Compress-Archive -Path * -DestinationPath ../skin.zip`，再将文件重命名为 `.skin.audcore`。请使用唯一稳定的 ID，更新时沿用 ID 并提高版本号。

```js
const stop = await window.audcore.state.subscribe(event => {
  // 先接收快照，再按顺序处理增量；界面读取宿主真实状态。
  console.log(event);
});
// 页面清理时调用 stop()；电平只在需要时单独订阅。
```

宿主注入 `window.audcore`；不要自行通过 WebSocket 模拟真实宿主。菜单和标准浮层调用宿主接口，页面负责入口和界面。显示颜色使用 `channels[].displayColor`；设备名称使用宿主提供的标签。缩放与系统 DPI 分开；亮暗采用全局设置，支持单一主题的皮肤使用自己声明的主题；声核本体仍可自由切换亮色或暗色，不受皮肤支持范围限制。不为每个皮肤单独保存亮暗选择。休眠、恢复和订阅生产由宿主管理。

启动时若 `window.audcore.window.requiresStartup()` 为真，调用 `showUnderCover()`，在实际界面完成首帧绘制后调用 `presentFrame()`；失败调用 `startupFailed()`。不要用资源加载完成代替界面首帧。官网模拟只使用模拟状态和操作，不代表已连接本机声核。

## 网页接口使用规则

以下方法均以 `window.audcore.` 开头。除同步读取和启动交接外，跨桥方法返回 Promise；失败会 reject。状态以宿主推送为准，命令成功不代表可以跳过后续状态更新。接口行为以当前宿主版本为准。

通用参数：`id` 为通道 ID，`instance` 为效果器实例 ID，`index` 为对应列表位置，`db` 为分贝，布尔参数表示目标状态。`expectedChannel`、`expectedEffect`、`expected`、`expectedTarget`、`expectedRack` 是操作时的身份或列表快照，用于拒绝过期操作；应从当前状态保存，涉及复制和文件拖入的接口尤其需要完整快照。发送列表以当前状态中的 `sends` 为准。接口签名展示了 JavaScript 参数，不代表可随意省略身份校验。

### 状态、通知和电平

| 方法 | 用途 / 返回 |
| --- | --- |
| `state.subscribe(listener, options = {})` | 订阅权威状态，返回 Promise，兑现为取消订阅函数；当前仅允许一个状态订阅。`options.effectParameters` 为 `true` 时启用效果器参数推送 |
| `state.resync()` | 发现修订缺口时请求当前快照 |
| `notifications.subscribe(listener)` | 监听提示，同步返回取消订阅函数；包括 `error`、`info`、`recording_saved`、`recording_expired` |
| `meters.subscribe(listener, options = {})` | 订阅可丢弃的电平帧；`options.loudness` 可请求响度，仅允许一个电平订阅；返回取消订阅函数 |
| `meters.setLoudness(enabled)` | 改变响度订阅需求 |
| `i18n.getLanguage()` | 同步读取缓存语言 |
| `i18n.t(key)` | 同步读取公共翻译；具体格式见 `i18n-cache.mjs` |
| `i18n.setLanguage(language)` | 请求切换语言 |
| `close({ releaseHost = true } = {})` | 关闭桥并释放监听；正常页面代码应在卸载时清理订阅 |

状态订阅先收到 `snapshot`，之后收到连续修订号的 `change`、`patch`、`graph_patch`、`channel`、`channel_batch`、`effect_batch`、`order`、`structure`、`primary`；发现缺口应停止应用增量并重同步。电平属于瞬时数据，可以合并或丢弃，不占权威修订号。休眠和恢复由宿主管理，不用网页定时轮询状态。`recording_saved` 提供 `name` 和 `token`，可调用 `recording.revealSaved(token)` 定位保存结果。

### 皮肤数据存储

从声核 v0.0.4110 起，可使用两个独立的异步存储区；宿主根据当前皮肤 ID 自动隔离，无需传入 ID。更新皮肤时应保持 ID 不变。

| 存储区 | 用途 | 保存方式 |
| --- | --- | --- |
| `audcore.document.storage` | 当前工程的皮肤数据，例如布局 | 保存或另存工程时写入工程文件；会话自动保存和恢复也包含这些数据。切换工程后读取新工程的数据 |
| `audcore.local.storage` | 本机皮肤偏好，例如界面选项 | 写入声核状态目录的 `skin-storage.json`，在不同工程间共用，不随工程分享 |

两个存储区的方法一致，均返回 Promise；失败会 reject：

| 方法 | 返回 / 作用 |
| --- | --- |
| `get(key)` | 获取 JSON 值；键不存在时返回 `null` |
| `set(key, value)` | 保存 JSON 值，返回 `null` |
| `remove(key)` | 删除指定键，返回 `null` |
| `keys()` | 返回当前存储区的键数组 |
| `clear()` | 清除当前皮肤在当前存储区的所有键，返回 `null` |

键为字符串，最多 256 个 UTF-8 字节，不能包含控制字符；值必须可序列化为 JSON。每个皮肤在每个存储区的数据总量上限为 1 MiB（JSON 序列化后），单次请求还受消息大小限制。`null` 是合法值，因此 `get()` 不能区分已保存的 `null` 和不存在的键；需要区分时使用 `keys()`。这些接口不提供变更订阅，按需读取即可。

```js
const project = window.audcore.document.storage;
const local = window.audcore.local.storage;

await project.set("layout", { columns: 3 });
const layout = await project.get("layout");
await local.set("showMeters", true);
const showMeters = await local.get("showMeters");
// 删除单个键：await project.remove("layout");
```

请处理 Promise 错误。工程数据会随工程文件复制或分享，本机数据不会；不要将秘密信息存入这两个存储区。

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


### 播放、工程和历史

| 方法 | 用途 |
| --- | --- |
| `transport.setPlaying(playing)` | 请求播放或暂停 |
| `recording.revealSaved(token)` | 显示刚保存的录音 |
| `document.new()` / `document.open()` / `document.save()` | 新建、打开或保存工程 |
| `history.beginEdit()` / `history.endEdit()` | 将连续拖动等操作组织为一次编辑；结束或页面隐藏时关闭编辑 |
| `history.undo()` / `history.redo()` | 撤销 / 重做 |
| `settings.open()` / `performance.open()` | 打开宿主设置 / 性能面板 |

### 通道与发送

| 方法 | 用途 |
| --- | --- |
| `channel.addNode(kind, index, binding)` | 新建已接好输入或输出的通道。kind 取 `input` 或 `output`，binding 传当前图的 `[声道偏移, 设备条目或 null, backend, 对应输入或输出设备]`，设备变化后需要重新选择 |
| `channel.add(mode)` | 按模式新建通道 |
| `channel.remove(id, expectedChannel)` | 删除通道 |
| `channel.setName(id, name, expectedChannel)` | 修改名称 |
| `channel.setMute(id, muted, expectedChannel, options?)` | 静音 |
| `channel.setMutes(items)` | 批量设置多通道静音（仅在声明 `linking.channel: true` 时可用） |
| `channel.setSolo(id, solo, expectedChannel, options?)` | 独奏 |
| `channel.setSolos(items)` | 批量设置多通道独奏（仅在声明 `linking.channel: true` 时可用） |
| `channel.setSoloSafe(id, safe, expectedChannel)` | 独奏保护 |
| `channel.setGain(id, db, expectedChannel, options?)` | 设置音量 |
| `channel.setGains(items)` | 批量设置多通道音量（仅在声明 `linking.channel: true` 时可用） |
| `channel.setRecording(id, recording, expectedChannel, options?)` | 设置录音 |
| `channel.setRecordings(items)` | 批量设置多通道录音（仅在声明 `linking.recording: true` 时可用） |
| `channel.getPan(id, expectedChannel)` | 读取当前声向 `{pan, pan_rotation}`。旋转期间快照和增量中的 `pan` 是播放零点的基准角度，未设置时按 0 处理 |
| `channel.setPan(id, degrees, expectedChannel)` | 设置 −180 至 180 度的固定声向，同时停转。传 0 归正 |
| `channel.setPanRotation(id, seconds, expectedChannel)` | 保持当前角度切换转速。可选 ±1、±2、±4、±8、±16 秒，负数反向，0 停在当前位置。跟随全局播放和暂停 |
| `channel.setPhase(id, degrees, expectedChannel)` | 设置相位 |
| `channel.setFxBypass(id, bypass, expectedChannel, options?)` | 旁通通道效果链 |
| `channel.setFxBypasses(items)` | 批量旁通多通道效果链（仅在声明 `linking.channel: true` 时可用） |
| `channel.setInput(id, index, expectedChannel)` | 设置输入 |
| `channel.setHidden(id, hidden, expectedChannel)` / `channel.showHidden()` | 隐藏通道 / 显示隐藏通道 |
| `channel.setAlignRight(id, right, expectedChannel)` | 设置通道靠右 |
| `channel.setOrder(ids, expected)` | 按完整 ID 列表排序 |
| `channel.addSend(id, targetId, expectedChannel)` | 添加发送 |
| `channel.removeSend(id, index, expected)` | 删除发送 |
| `channel.removeSends(routes)` | 一次移除多条发送，每项为 `{ id, index, expected }`，expected 须含通道身份 channel。任一项已改变则整体取消 |
| `channel.moveSend(id, from, to, expected, expectedChannel)` | 调整发送顺序 |
| `channel.setSendLevel(id, index, db, expected)` | 设置发送电平 |
| `channel.setSendEnabled(id, index, enabled, expected)` | 启用或停用发送 |
| `channel.setSendTap(id, index, tap, expected)` | 设置发送取点 |

### 单次跳过联动

音量、静音、独奏、效果链旁通、单效果器旁通、通道录音都接受末尾选项 `{ skipLink: true }`。未传或传 false 时沿用原有联动。只影响本次操作，保留分组和输入互斥。无需声明自有链接。拖动时每次发送当前 Ctrl 状态。

```js
await window.audcore.channel.setGain(id, db, { skipLink: event.ctrlKey });
await window.audcore.channel.setMute(id, true, expectedChannel, { skipLink: true });
await window.audcore.effect.setBypass(id, instance, true, expectedEffect, { skipLink: true });
```

省略身份时可以把选项放在身份参数的位置。需要防止旧控件误改替换后的通道或效果器时，保留身份参数。

### 声向示例

从声核 v0.0.4506 起，订阅状态后使用通道的数值 ID 和身份信息。下例从当前方向开始反向旋转，每 4 秒一圈。暂停时保持方向，继续播放时恢复旋转。

```js
async function reversePan(channel) {
  const { id, chain_uuid = null, source_uuid = null } = channel;
  const expected = { chain_uuid, source_uuid };
  const api = window.audcore.channel;
  await api.setPanRotation(id, -4, expected);
  return api.getPan(id, expected);
}
```

将转速改为 0 可停在当前位置。要停转并归正，调用 `api.setPan(id, 0, expected)`。使用状态订阅接收设置变化，旋转时宿主不会逐帧推送角度。

### 效果器和文件拖放

| 方法 | 用途 |
| --- | --- |
| `effect.openBrowser(id, expectedChannel)` | 打开宿主效果器选择界面 |
| `effect.openEditor(id, instance, expectedEffect)` | 打开效果器界面 |
| `effect.move(id, instance, index, expectedEffect, expectedTarget)` | 移动效果器 |
| `effect.moveSlot(id, instance, index, expectedEffect, expectedTarget)` | 按链接插槽移动效果器 |
| `effect.copyTo(id, instance, target, index, expectedEffect, expectedChannel, expectedRack)` | 复制效果器到目标通道 |
| `effect.setBypass(id, instance, bypass, expectedEffect, options?)` | 设置效果器旁通 |
| `effect.setBypasses(items)` | 批量设置多通道效果器旁通（仅在声明 `linking.channel: true` 时可用） |
| `effect.setOffline(id, instance, offline, expectedEffect)` | 设置单个效果器的离线状态，订阅读取 `rack[].offline` |
| `effect.setWet(id, instance, wet, expectedEffect)` | 设置干湿比例 |
| `effect.getParameters(id, instance, expectedEffect?)` | 一次读取指定效果器的参数数组 |
| `effect.getParameter(id, instance, parameter, expectedEffect?)` | 按参数 ID 读取单项 |
| `effect.onParameters(listener)` | 监听效果器参数推送，同步返回取消订阅函数；需在 `state.subscribe` 中传入 `{ effectParameters: true }` |
| `effect.setPrimary(id, instance, parameter, normalized, expectedEffect)` | 设置主要参数的归一化值 |
| `effect.setParameter(id, instance, parameter, normalized, expectedEffect)` | 按参数 ID 写入 0 到 1 的归一化值，支持隐藏通道；支持撤销和重做 |
| `effect.resetPrimary(id, instance, parameter, expectedEffect)` | 重置主要参数 |
| `effect.remove(id, instance, expectedEffect)` | 移除效果器 |
| `effect.insertDroppedFile(file, channel, index, expectedChannel, expectedRack)` | 将真实拖入的文件交宿主处理并插入效果链 |
| `audio.dropFile(file, channel, expectedChannel)` | 将真实拖入的音频文件交宿主处理 |

网页拖放使用宿主提供的真实文件对象，不接受网页伪造的本机路径。文件类型、目标和身份由宿主校验。

### 效果器参数

收到首份状态快照后即可读取，不需要开启参数订阅。列表与单项使用下方推送中的同一套参数字段，包含只读项，排除隐藏参数。离线、未加载或身份已变化时请求失败。参数 ID 是数字，不应使用列表位置代替。持续显示变化请订阅，避免轮询。

```js
const fx = window.audcore.effect;
const parameters = await fx.getParameters(id, instance, expectedEffect);
const first = parameters.find(p => p.writable);
if (first) {
  const current = await fx.getParameter(id, instance, first.id, expectedEffect);
  console.log(current.title, current.display ?? current.normalized);
}
```

从声核 v0.0.4499 起，在 `state.subscribe(listener, { effectParameters: true })` 中启用参数订阅，通过 `effect.onParameters(listener)` 接收各已加载效果器的参数列表及其 `expectedEffect`。每条推送项包含 `channel`、`instance`、`expectedEffect` 和 `parameters`（每项含 `id`、`title`、`shortTitle`、`units`、`normalized`、`plain`、`display`、`names`、`writable`、`defaultNormalized`、`stepCount`）。

```js
const stopParams = window.audcore.effect.onParameters(updates => {
  for (const item of updates) console.log(item.instance, item.parameters);
});
// 已订阅状态的皮肤直接在原订阅中启用 effectParameters。
const stopState = await window.audcore.state.subscribe(onState, { effectParameters: true });
```

调用 `effect.setParameter` 写入时，回执中的 `normalized` 是宿主当前读到的值，`queued_normalized` 表示已经接受、等待效果器确认的值。参数变化以宿主推送为准，皮肤、效果器窗口与本地 WebSocket API 均同步接收同一控制器的更新。

### 自有链接与多通道批量接口

皮肤可在 `manifest.json` 中独立声明是否自行实现 **通道链接**（`linking.channel`）和 **通道录音链接**（`linking.recording`），两项均为可选布尔值，缺省为 `false`（沿用宿主原有链接功能，不影响现有皮肤）：

- **`linking.channel: true`**：
  - 自动关闭宿主原有的通道链接展开（`mute`、`gain`、`solo`、`ExclusiveSolo`、`fx_bypass`、效果器 `bypass` 与槽位对齐 `slots`），并将通道链接交由皮肤自行控制；宿主原有的 **输入互斥** 保持生效。
  - `effect.move` 改为普通无槽位链接移动；`effect.moveSlot`、`menu.openLink`、`menu.openLinkSettings` 将返回错误。
  - 开放通道批量接口（单次事务、单条撤销记录、每个目标支持附带身份快照且不允许重复 ID）：
    - `channel.setMutes([{ id, muted, expectedChannel? }, ...])`（先执行静音，再按顺序取消静音并保留输入互斥）
    - `channel.setGains([{ id, db, expectedChannel? }, ...])`（遵守 0 dB 推子上限设置）
    - `channel.setSolos([{ id, solo, expectedChannel? }, ...])`
    - `channel.setFxBypasses([{ id, bypass, expectedChannel? }, ...])`
    - `effect.setBypasses([{ id, instance, bypass, expectedEffect? }, ...])`
  - **全局快捷键混合联动**：
    - `linking.subscribeShortcuts(listener)`：皮肤可见且已订阅时，宿主将全局通道静音与效果器旁通快捷键转发给皮肤（事件为 `{ action: "channel_mute", id }` 或 `{ action: "effect_bypass", id, instance }`），由皮肤按自有规则调用批量接口执行。
    - `linking.setShortcutRules(rules)`：同步声明式联动表到当前工程的皮肤存储，在皮肤隐藏、销毁或托盘静默启动未打开界面时由宿主直接按 UUID 查表执行（传入 `null` 清除规则；未配置规则时按单通道/单效果器切换，不触发旧链接组）：

```js
await window.audcore.linking.setShortcutRules({
  channelMutes: {
    "<source_chain_uuid>": {
      mute: [{ chainUuid: "<target_uuid>", muted: true }],
      unmute: [
        { chainUuid: "<target_uuid>", muted: false },
        { chainUuid: "<mutex_uuid>", muted: true }
      ]
    }
  },
  effectBypasses: {
    "<source_effect_uuid>": {
      bypass: [{ effectUuid: "<target_effect_uuid>", bypass: true }],
      unbypass: [{ effectUuid: "<target_effect_uuid>", bypass: false }]
    }
  }
});
```

- **`linking.recording: true`**：
  - 自动关闭宿主原有的 `recording_group` 录音分组展开；`menu.openRecording` 自动隐藏「录音分组 / 清空分组」，仅保留「录制时机」。
  - 开放录音批量接口：`channel.setRecordings([{ id, recording, expectedChannel? }, ...])`，在同一次宿主调度内同步启停多通道录音。

### 宿主菜单

菜单内容和操作由宿主处理；皮肤负责入口及锚点。锚点和身份应从当前交互与状态生成，坐标约定见下面原生与网页坐标说明。菜单类请求可能等待用户关闭界面，不套用普通请求超时。

| 方法 | 打开的菜单 |
| --- | --- |
| `menu.openSystem(anchor)` | 主菜单 |
| `menu.openTransport(anchor)` | 播放控制 |
| `menu.openAddChannel(anchor)` | 新增通道 |
| `menu.openChannelList(anchor)` | 通道列表 |
| `menu.openChannelSettings(id, expectedChannel)` | 直接打开通道设置，校验当前通道身份 |
| `menu.openChannel(id, anchor, expectedChannel, inputContext = false)` | 通道菜单，可指定输入上下文 |
| `menu.openInput(id, anchor, expectedChannel)` | 输入选择 |
| `menu.openInputContext(id, anchor, expectedChannel)` | 输入右键菜单 |
| `menu.openShortcut(id, anchor, expectedChannel)` | 通道快捷键 |
| `menu.openRecording(id, anchor, expectedChannel)` | 录音 |
| `menu.openLink(id, anchor, expectedChannel)` | 通道链接 |
| `menu.openLinkSettings(id, anchor, expectedChannel)` | 链接设置 |
| `menu.openSolo(id, anchor, expectedChannel)` | 独奏 |
| `menu.openAddSend(id, anchor, expectedChannel)` | 新增发送 |
| `menu.openSend(id, index, anchor, expected)` | 发送菜单 |
| `menu.openSendPrimary(id, index, anchor, expected)` | 发送主要控制 |
| `menu.openEffect(id, instance, anchor, expectedEffect)` | 效果器菜单 |

### 外观和窗体

| 方法 | 用途 |
| --- | --- |
| `appearance.setTheme(theme)` | 请求 `dark` 或 `light`，由宿主按皮肤声明校验并推送确认 |
| `appearance.setScale(scale)` | 请求皮肤缩放；独立于系统 DPI |
| `window.getBounds()` | 读取物理位置、逻辑客户区尺寸、DPI 和置顶状态 |
| `window.setBounds({x, y, width, height})` | 请求调整窗口，字段可省略；成功表示宿主已接受 |
| `window.subscribeBounds(listener)` | 订阅窗口变化，返回取消订阅函数 |
| `window.getDisplays()` | 读取显示器、工作区物理坐标与 DPI |
| `window.setAlwaysOnTop(enabled)` | 修改声核共用的置顶设置 |
| `window.minimize()` / `window.toggleMaximize()` / `window.close()` | 最小化、切换最大化、关闭控制台 |
| `window.startDrag()` | 左键按下时委托宿主拖动窗体 |
| `window.startResize(direction)` | 委托调整窗体，方向为 `north`、`south`、`east`、`west`、`northEast`、`northWest`、`southEast`、`southWest` |
| `window.requiresStartup()` | 同步判断是否需要原生启动遮盖交接 |
| `window.showUnderCover()` | 请求在原生启动遮盖下显示网页 |
| `window.presentFrame()` | 最终界面绘制完成后通知宿主交接 |
| `window.startupFailed()` | 通知启动失败 |

窗体的 `x`、`y` 是虚拟桌面物理像素（可能为负），`width`、`height` 为 96 DPI 逻辑客户区尺寸；显示器 `bounds` 和 `workArea` 均使用物理像素。宿主按皮肤清单限制尺寸，拒绝无法在屏幕中看到的位置；异步移动的最终结果以订阅通知为准。浏览器预览使用模拟数据，不会改变真实浏览器窗体。

桌宠使用普通矩形窗口，整个客户区正常接收鼠标；无需透明背景或鼠标穿透。皮肤可以在同一窗体内切换小桌宠和展开面板。宿主菜单及浮层位于同一窗口内，打开前应先通过 `setBounds` 展开，并等待 `subscribeBounds` 推送实际尺寸，避免小窗口裁切内容；设置界面仍由宿主提供。

`state.display` 的 `dpi`、`clientWidth`、`clientHeight` 由宿主推送；客户区尺寸为 96 DPI 逻辑像素，皮肤缩放不重复乘入。网页模拟无法读取实际 DPI。声明默认、最小、最大尺寸及主题、缩放范围使用皮肤清单，参考本文的清单示例。

## 皮肤列表预览

网页皮肤的 `manifest.json` 可选声明 `"preview": "web/preview.png"`；路径必须指向包内已有 PNG，不允许越过包目录。设置页按 4:3 区域显示预览，未提供时显示“暂无预览”。官方目录将预览图片地址、大小和 SHA-256 写入签名清单；宿主校验后缓存，安装包和预览图均只从官网扩展目录获取。原生皮肤的官方预览也由目录提供。

官方目录与下载资源由声核维护；自行制作的皮肤可通过声核的打开文件入口安装。

正在使用的网页皮肤更新时，宿主保留主窗体，释放旧 WebView 和皮肤文件租约后安装，再在同一窗体恢复网页；失败时尝试恢复旧版本。原生 ABI 0.2 由皮肤创建并拥有 HWND，更新原生模块仍须销毁并重建该皮肤的窗体。

## 预览和已知边界

官网模拟由 `browser-preview.mjs` 和 `mock-audcore.mjs` 提供，使用固定数据及模拟菜单、设置、效果器选择等；部分操作只改变内存。它不安装皮肤、不操作真实音频或工程，也不连接本机程序。真实宿主的菜单与浮层定位、裁切、焦点及关闭行为仍需实际验证；本清单不将模拟通过等同于真实接入完成。

接口仍在持续完善；请根据当前声核版本验证实际行为，并处理不支持的接口和错误。
