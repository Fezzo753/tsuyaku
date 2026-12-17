// Everything the app says, in each language it can be used in. One line per
// phrase: English, 日本語, 简体中文, 繁體中文, 한국어. A guest has usually just
// scanned a code and may not read a word of English, so all of it matters.
// To add a language: a column here, and a line in LANGUAGES in text.js.

const LANGS = ['en', 'ja', 'zh', 'zh-Hant', 'ko'];

const TEXT = {
  // The bar at the bottom
  settings: ['Settings', '設定', '设置', '設定', '설정'],
  display: ['Display', '表示', '显示', '顯示', '화면'],
  swap: ['Swap', '切り替え', '切换', '切換', '전환'],
  sessions: ['Sessions', '履歴', '记录', '紀錄', '기록'],
  startListening: ['Start listening', '聞き取りを開始', '开始收听', '開始收聽', '듣기 시작'],
  stopListening: ['Stop listening', '聞き取りを停止', '停止收听', '停止收聽', '듣기 중지'],
  swapSides: ['Swap sides', '位置を入れ替え', '交换位置', '交換位置', '위치 바꾸기'],
  swapOrder: ['Swap the order', '順番を入れ替え', '调换顺序', '調換順序', '순서 바꾸기'],
  showLanguage: [(l) => `Show ${l}`, (l) => `${l}を表示`, (l) => `显示${l}`, (l) => `顯示${l}`, (l) => `${l} 표시`],

  // Display
  layout: ['Layout', 'レイアウト', '布局', '版面', '레이아웃'],
  text: ['Text', '文字', '文字', '文字', '글자'],
  colours: ['Colours', '色', '颜色', '顏色', '색상'],
  show: ['Show', '表示', '显示', '顯示', '표시'],
  split: ['Split', '分割', '分屏', '分割畫面', '나눠 보기'],
  lines: ['Line by line', '交互', '逐行对照', '逐行對照', '한 줄씩'],
  tapHelp: ['Tap a line to see it in the other language.', '行をタップすると、もう一方の言語で表示されます。', '点一下某一行，即可查看另一种语言。', '點一下某一行，即可查看另一種語言。', '줄을 탭하면 다른 언어로 볼 수 있습니다.'],
  first: ['Translation above the original', '翻訳を原文の上に表示', '译文显示在原文上方', '譯文顯示在原文上方', '번역을 원문 위에 표시'],
  flip: ['Turn the top half around, for someone sitting opposite', '上半分を逆さにする（向かいに座る人のため）', '上半部分倒过来，方便坐在对面的人看', '上半部倒過來，方便坐在對面的人看', '맞은편에 앉은 사람을 위해 위쪽 절반을 뒤집기'],
  languages: ['Languages', '言語', '语言', '語言', '언어'],
  secondLanguage: ['Second language', '2つ目の言語', '第二种语言', '第二種語言', '두 번째 언어'],
  hideBars: ['Hide the browser’s bars', 'ブラウザのバーを隠す', '隐藏浏览器栏', '隱藏瀏覽器列', '브라우저 막대 숨기기'],
  showBars: ['Show the browser’s bars', 'ブラウザのバーを表示', '显示浏览器栏', '顯示瀏覽器列', '브라우저 막대 표시'],
  size: ['Text size', '文字の大きさ', '文字大小', '文字大小', '글자 크기'],
  leading: ['Line height', '行の高さ', '行高', '行高', '줄 높이'],
  gap: ['Space between sentences', '文と文の間隔', '句子间距', '句子間距', '문장 사이 간격'],
  bold: ['Translations in bold', '翻訳を太字にする', '译文加粗', '譯文加粗', '번역을 굵게'],
  liveWords: ['Show words while they’re being said', '話している途中の言葉も表示する', '显示正在说的话', '顯示正在說的話', '말하는 중인 단어도 표시'],
  navy: ['Navy', '紺', '藏青', '藏青', '남색'],
  dark: ['Dark', 'ダーク', '深色', '深色', '다크'],
  light: ['Light', 'ライト', '浅色', '淺色', '라이트'],
  contrast: ['High contrast', 'ハイ\u200bコントラスト', '高对比度', '高對比', '고대비'], // may break after ハイ, nowhere else
  auto: ['Match device', '端末に合わせる', '跟随设备', '跟隨裝置', '기기 설정에 맞춤'],
  custom: ['Custom', 'カスタム', '自定义', '自訂', '사용자 지정'],
  background: ['Background', '背景', '背景', '背景', '배경'],
  textColour: ['Text', '文字', '文字', '文字', '글자'],
  microphone: ['Microphone', 'マイク', '麦克风', '麥克風', '마이크'],
  hard: ['Some of this text may be hard to read.', '読みにくい文字があるかもしれません。', '部分文字可能不易看清。', '部分文字可能不易看清。', '일부 글자가 잘 보이지 않을 수 있습니다.'],
  reset: ['Reset display', '表示を元に戻す', '恢复默认显示', '恢復預設顯示', '화면 설정 초기화'],

  // Settings
  appLanguage: ['App language', 'アプリの表示言語', '应用语言', '應用程式語言', '앱 언어'],
  defaultMic: ['Default microphone', '標準のマイク', '默认麦克风', '預設麥克風', '기본 마이크'],
  transcribeWith: ['Transcribe with', '文字起こしのサービス', '转写服务', '轉寫服務', '음성 인식 서비스'],
  translateWith: ['Translate with', '翻訳のモデル', '翻译模型', '翻譯模型', '번역 모델'],
  customNote: ['Each sentence appears when it’s finished, rather than word by word.', '言葉ごとではなく、1文が終わるごとに表示されます。', '每句话说完后才显示，而不是逐字显示。', '每句話說完後才顯示，而不是逐字顯示。', '단어마다가 아니라 한 문장이 끝날 때마다 표시됩니다.'],
  noTranscriptionKey: ['No transcription key yet', '文字起こしのキーがまだありません', '还没有转写密钥', '還沒有轉寫金鑰', '음성 인식 키가 아직 없습니다'],
  noTranslationKey: ['No translation key yet', '翻訳のキーがまだありません', '还没有翻译密钥', '還沒有翻譯金鑰', '번역 키가 아직 없습니다'],
  cantLoadList: ['Couldn’t load the list', '一覧を読み込めませんでした', '无法加载列表', '無法載入清單', '목록을 불러오지 못했습니다'],
  loading: ['Loading…', '読み込み中…', '正在加载…', '載入中…', '불러오는 중…'],
  politeness: ['Politeness in Japanese and Korean', '日本語と韓国語の丁寧さ', '日语和韩语的礼貌程度', '日語和韓語的禮貌程度', '일본어와 한국어의 높임 수준'],
  casual: ['Casual, for friends and partners', 'くだけた言い方（友人や恋人に）', '随意，适合朋友和伴侣', '隨意，適合朋友和伴侶', '반말 (친구나 연인에게)'],
  polite: ['Polite, for most people', '丁寧（たいていの人に）', '礼貌，适合大多数人', '禮貌，適合大多數人', '존댓말 (대부분의 사람에게)'],
  formal: ['Formal, for business', 'かしこまった言い方（仕事で）', '正式，适合商务', '正式，適合商務', '격식체 (업무용)'],
  pause: ['Finish a line after a pause of', '1行を区切る間の長さ：', '停顿多久后结束一句：', '停頓多久後結束一句：', '이만큼 쉬면 한 줄을 끝냄:'],
  seconds: [(n) => `${n} seconds`, (n) => `${n}秒`, (n) => `${n}秒`, (n) => `${n}秒`, (n) => `${n}초`],
  pauseHelp: ['Shorter translates sooner. Longer cuts people off less.', '短いほど早く翻訳され、長いほど話の途中で切れにくくなります。', '越短翻译得越快，越长越不容易打断说话。', '越短翻譯得越快，越長越不容易打斷說話。', '짧을수록 빨리 번역되고, 길수록 말이 덜 끊깁니다.'],
  terms: ['Names and terms', '名前と用語', '名字和术语', '名字和術語', '이름과 용어'],
  termsHelp: [
    'One per line. Use = to fix a translation. Some services charge more while this list is in use: ElevenLabs 20% more.',
    '1行に1つ。訳を決めておくには = を使います。この一覧を使うと料金が上がるサービスもあります（ElevenLabsは20%増し）。',
    '每行一个。用 = 固定译法。使用此列表时，部分服务会多收费（ElevenLabs 多收 20%）。',
    '每行一個。用 = 固定譯法。使用此清單時，部分服務會多收費（ElevenLabs 多收 20%）。',
    '한 줄에 하나씩 입력하세요. 번역을 고정하려면 = 를 쓰세요. 이 목록을 쓰면 요금이 오르는 서비스도 있습니다 (ElevenLabs는 20% 추가).',
  ],
  done: ['Done', '完了', '完成', '完成', '완료'],

  // Sessions
  sessionsTitle: ['Sessions', '会話の履歴', '对话记录', '對話紀錄', '대화 기록'],
  close: ['Close', '閉じる', '关闭', '關閉', '닫기'],
  back: ['Back', '戻る', '返回', '返回', '뒤로'],
  twoConnected: ['Two devices are connected.', '2台の端末がつながっています。', '两台设备已连接。', '兩台裝置已連線。', '두 기기가 연결되었습니다.'],
  waitingOther: ['Waiting for the other device.', 'もう1台を待っています。', '正在等待另一台设备。', '正在等待另一台裝置。', '다른 기기를 기다리는 중입니다.'],
  showCode: ['Show QR code', 'QRコードを表示', '显示二维码', '顯示 QR 碼', 'QR 코드 보기'],
  endSession: ['End session', '会話を終了', '结束对话', '結束對話', '대화 종료'],
  newSession: ['New session', '新しい会話', '新对话', '新對話', '새 대화'],
  cantLoadSessions: ['Couldn’t load your saved sessions. Check the connection, then try again.', '保存した会話を読み込めませんでした。接続を確認して、もう一度お試しください。', '无法加载已保存的对话。请检查网络后重试。', '無法載入已儲存的對話。請檢查網路後再試。', '저장된 대화를 불러오지 못했습니다. 연결 상태를 확인한 후 다시 시도하세요.'],
  nothingSaved: ['Nothing saved yet. Everything you say is kept here.', 'まだ何も保存されていません。話した内容はすべてここに残ります。', '还没有保存任何内容。您说的话都会保存在这里。', '還沒有儲存任何內容。您說的話都會保存在這裡。', '아직 저장된 내용이 없습니다. 말한 내용은 모두 여기에 보관됩니다.'],
  today: ['Today', '今日', '今天', '今天', '오늘'],
  yesterday: ['Yesterday', '昨日', '昨天', '昨天', '어제'],
  lineCount: [(n) => `${n} ${n === 1 ? 'line' : 'lines'}`, (n) => `${n}行`, (n) => `${n}句`, (n) => `${n}句`, (n) => `${n}줄`],
  kindPerson: ['two devices in person', '2台・対面', '两台设备，面对面', '兩台裝置，面對面', '기기 2대, 대면'],
  kindOpen: ['two devices in person with microphones on', '2台・対面・マイクはオン', '两台设备，面对面，麦克风常开', '兩台裝置，面對面，麥克風常開', '기기 2대, 대면, 마이크 켜둠'],
  kindRemote: ['two devices remotely', '2台・リモート', '两台设备，远程', '兩台裝置，遠端', '기기 2대, 원격'],
  onScreen: ['on screen now', '表示中', '正在显示', '正在顯示', '지금 표시 중'],
  comma: [', ', '、', '，', '，', ', '], // between the parts of a description
  delete: ['Delete', '削除', '删除', '刪除', '삭제'],
  deleteSure: ['Delete for good?', '完全に削除しますか？', '确定永久删除？', '確定永久刪除？', '영구 삭제할까요?'],
  download: ['Download', 'ダウンロード', '下载', '下載', '다운로드'],
  continue: ['Continue', '続ける', '继续', '繼續', '이어서 하기'],
  notTranslated: ['(not translated)', '（未翻訳）', '（未翻译）', '（未翻譯）', '(번역 안 됨)'],
  conversation: [(date) => `Conversation, ${date}`, (date) => `会話 ${date}`, (date) => `对话 ${date}`, (date) => `對話 ${date}`, (date) => `대화 ${date}`],

  // A new session
  howManyDevices: ['How many devices?', '使う端末は何台？', '使用几台设备？', '使用幾台裝置？', '기기를 몇 대 사용하나요?'],
  oneDevice: ['One device', '1台', '一台设备', '一台裝置', '기기 1대'],
  oneDeviceNote: ['Everyone talks to this one.', '全員がこの端末に向かって話します。', '所有人都对着这台设备说话。', '所有人都對著這台裝置說話。', '모두 이 기기에 대고 말합니다.'],
  twoDevices: ['Two devices', '2台', '两台设备', '兩台裝置', '기기 2대'],
  twoDevicesNote: ['Each person uses their own.', 'それぞれが自分の端末を使います。', '每人使用自己的设备。', '每人使用自己的裝置。', '각자 자기 기기를 사용합니다.'],
  whereOther: ['Where is the other person?', '相手はどこにいますか？', '对方在哪里？', '對方在哪裡？', '상대방은 어디에 있나요?'],
  personHold: ['In person, hold to talk', '対面・押して話す', '面对面，按住说话', '面對面，按住說話', '대면, 눌러서 말하기'],
  personHoldNote: ['Hold the microphone to talk, so the two devices don’t pick up the same voice.', 'マイクを押している間だけ聞き取るので、2台が同じ声を拾いません。', '按住麦克风时才会收音，这样两台设备不会收到同一个声音。', '按住麥克風時才會收音，這樣兩台裝置不會收到同一個聲音。', '마이크를 누르고 있을 때만 들으므로, 두 기기가 같은 목소리를 받아 적지 않습니다.'],
  personOpen: ['In person, microphones on', '対面・マイクはオン', '面对面，麦克风常开', '面對面，麥克風常開', '대면, 마이크 켜두기'],
  personOpenNote: ['Both stay on. Each device keeps only its own speaker’s language and leaves the other voice to the other device.', 'どちらのマイクもオンのまま。各端末は持ち主の言語だけを記録し、相手の声は相手の端末に任せます。', '两个麦克风都保持开启。每台设备只记录自己使用者的语言，对方的声音交给对方的设备。', '兩個麥克風都保持開啟。每台裝置只記錄自己使用者的語言，對方的聲音交給對方的裝置。', '두 마이크 모두 켜져 있습니다. 각 기기는 자기 사용자의 언어만 기록하고, 상대방의 목소리는 상대방 기기에 맡깁니다.'],
  remote: ['Remote', 'リモート', '远程', '遠端', '원격'],
  remoteNote: ['The microphones stay on. If you’re also on a call, use headphones.', 'マイクはオンのままです。通話しながら使う場合は、イヤホンをお使いください。', '麦克风保持开启。如果同时在通话，请使用耳机。', '麥克風保持開啟。如果同時在通話，請使用耳機。', '마이크가 계속 켜져 있습니다. 통화 중이라면 이어폰을 사용하세요.'],
  youSpeak: ['You speak', 'あなたの言語', '您说的语言', '您說的語言', '내 언어'],
  theySpeak: ['They speak', '相手の言語', '对方说的语言', '對方說的語言', '상대방 언어'],
  twoLanguages: ['Choose two different languages.', '違う言語を2つ選んでください。', '请选择两种不同的语言。', '請選擇兩種不同的語言。', '서로 다른 언어 두 개를 선택하세요.'],
  endsCurrent: ['This ends the two-device session you’re in now.', '今の2台での会話は終了します。', '这会结束当前的两台设备对话。', '這會結束目前的兩台裝置對話。', '지금 진행 중인 기기 2대 대화가 종료됩니다.'],
  start: ['Start', '開始', '开始', '開始', '시작'],
  cantStart: [(why) => `Couldn’t start the session. ${why}`, (why) => `会話を開始できませんでした。${why}`, (why) => `无法开始对话。${why}`, (why) => `無法開始對話。${why}`, (why) => `대화를 시작하지 못했습니다. ${why}`],
  checkConnection: ['Check the connection.', '接続を確認してください。', '请检查网络。', '請檢查網路。', '연결 상태를 확인하세요.'],

  // Inviting the other device
  inviteTitle: ['Join from the other device', 'もう1台から参加', '从另一台设备加入', '從另一台裝置加入', '다른 기기에서 참여'],
  pointCamera: ['Point the other device’s camera at this.', 'もう1台のカメラでこれを読み取ってください。', '用另一台设备的相机扫描这个二维码。', '用另一台裝置的相機掃描這個 QR 碼。', '다른 기기의 카메라로 이 코드를 비추세요.'],
  orOpen: [ // the address goes where {address} is
    'Or open {address} on it and type this number:',
    'または、もう1台で {address} を開いて、この番号を入力してください：',
    '或者在另一台设备上打开 {address}，然后输入这个号码：',
    '或者在另一台裝置上開啟 {address}，然後輸入這個號碼：',
    '또는 다른 기기에서 {address} 에 접속해 이 번호를 입력하세요:',
  ],
  copyLink: ['Copy link instead', '代わりにリンクをコピー', '改为复制链接', '改為複製連結', '대신 링크 복사'],
  copied: ['Copied', 'コピーしました', '已复制', '已複製', '복사했습니다'],
  cantCopy: ['Couldn’t copy the link', 'リンクをコピーできませんでした', '无法复制链接', '無法複製連結', '링크를 복사하지 못했습니다'],
  codeHelp: [
    'The QR code works until you end the session, or until this device has been away for 30 minutes. The number works once, within 30 minutes. Their transcription and translation use your credit.',
    'QRコードは、会話を終了するか、この端末が30分間離れるまで使えます。番号は30分以内に1回だけ使えます。相手の文字起こしと翻訳にも、あなたのクレジットが使われます。',
    '二维码在您结束对话前一直有效，本设备离开 30 分钟后失效。号码只能使用一次，30 分钟内有效。对方的转写和翻译也会使用您的额度。',
    'QR 碼在您結束對話前一直有效，本裝置離開 30 分鐘後失效。號碼只能使用一次，30 分鐘內有效。對方的轉寫和翻譯也會使用您的額度。',
    'QR 코드는 대화를 종료하거나 이 기기가 30분 동안 연결되지 않을 때까지 사용할 수 있습니다. 번호는 30분 안에 한 번만 쓸 수 있습니다. 상대방의 음성 인식과 번역에도 내 크레딧이 사용됩니다.',
  ],
  noNumber: ['Couldn’t get a number. The QR code and link still work.', '番号を取得できませんでした。QRコードとリンクは使えます。', '无法获取号码。二维码和链接仍然可用。', '無法取得號碼。QR 碼和連結仍可使用。', '번호를 받지 못했습니다. QR 코드와 링크는 계속 사용할 수 있습니다.'],
  qrCode: ['QR code', 'QRコード', '二维码', 'QR 碼', 'QR 코드'],

  // Joining someone else's session
  choose: ['Choose your language', '言語を選んでください', '请选择语言', '請選擇語言', '언어를 선택하세요'],
  enterCode: ['Enter the number shown on the other device', '相手の端末に表示されている番号を入力してください', '请输入对方设备上显示的号码', '請輸入對方裝置上顯示的號碼', '상대방 기기에 표시된 번호를 입력하세요'],
  join: ['Join', '参加', '加入', '加入', '참여'],
  wrongCode: ['That number isn’t right, or it has been used already. Ask for a new one.', '番号が正しくないか、すでに使われています。新しい番号をもらってください。', '号码不正确，或者已经用过了。请向对方要一个新号码。', '號碼不正確，或已經用過了。請向對方要一個新號碼。', '번호가 틀렸거나 이미 사용된 번호입니다. 새 번호를 요청하세요.'],
  tooMany: ['Too many tries. Wait a minute, then try again.', '試行回数が多すぎます。1分ほど待ってから、もう一度お試しください。', '尝试次数过多。请等一分钟后再试。', '嘗試次數過多。請等一分鐘後再試。', '시도 횟수가 너무 많습니다. 1분 후에 다시 시도하세요.'],
  noServer: ['Couldn’t connect. Check the connection, then try again.', '接続できませんでした。接続を確認して、もう一度お試しください。', '无法连接。请检查网络后重试。', '無法連線。請檢查網路後再試。', '연결할 수 없습니다. 연결 상태를 확인한 후 다시 시도하세요.'],
  saved: ['What’s said is transcribed and saved by the person who invited you.', '会話の内容は文字に起こされ、招待した人の履歴に保存されます。', '对话内容会转成文字，并由邀请您的人保存。', '對話內容會轉成文字，並由邀請您的人儲存。', '대화 내용은 글로 기록되어 초대한 분의 기록에 저장됩니다.'],

  // Two devices, while talking
  hold: [
    'Hold the microphone while you talk. Or tap it to keep it on: it turns off after 2 seconds of quiet. What you say appears on the other device, translated.',
    'マイクを押しながら話してください。タップするとオンのままになり、2秒間話さないとオフになります。話した内容は、相手の画面に翻訳されて表示されます。',
    '按住麦克风说话。也可以点一下让它保持开启，停止说话2秒后会自动关闭。您说的话会翻译后显示在对方的屏幕上。',
    '按住麥克風說話。也可以點一下讓它保持開啟，停止說話2秒後會自動關閉。您說的話會翻譯後顯示在對方的螢幕上。',
    '마이크를 누른 채로 말씀하세요. 한 번 탭하면 계속 켜져 있다가, 2초 동안 말이 없으면 꺼집니다. 말씀하신 내용은 번역되어 상대방 화면에 표시됩니다.',
  ],
  tap: [
    'Tap the microphone and talk. It stays on until you tap it again. If you’re also on a call, use headphones.',
    'マイクをタップして話してください。もう一度タップするまで、オンのままです。通話しながら使う場合は、イヤホンをお使いください。',
    '点一下麦克风即可说话，再点一下即可关闭。如果同时在通话，请使用耳机。',
    '點一下麥克風即可說話，再點一下即可關閉。如果同時在通話，請使用耳機。',
    '마이크를 탭하고 말씀하세요. 다시 탭할 때까지 켜져 있습니다. 통화 중이라면 이어폰을 사용해 주세요.',
  ],
  open: [
    'Tap the microphone and talk. It stays on until you tap it again. Each device only writes down its own speaker’s language, and leaves the other person to theirs.',
    'マイクをタップして話してください。もう一度タップするまでオンのままです。各端末は持ち主の言語だけを記録し、相手の言葉は相手の端末が記録します。',
    '点一下麦克风即可说话，再点一下即可关闭。每台设备只记录自己使用者的语言，对方的话由对方的设备记录。',
    '點一下麥克風即可說話，再點一下即可關閉。每台裝置只記錄自己使用者的語言，對方的話由對方的裝置記錄。',
    '마이크를 탭하고 말씀하세요. 다시 탭할 때까지 켜져 있습니다. 각 기기는 자기 사용자의 언어만 기록하고, 상대방의 말은 상대방 기기가 기록합니다.',
  ],
  locked: ['The microphone is staying on. It turns off after 2 seconds of quiet, or when you tap it.', 'マイクはオンのままです。2秒間話さないか、もう一度タップするとオフになります。', '麦克风保持开启。停止说话2秒或再点一下，即会关闭。', '麥克風保持開啟。停止說話2秒或再點一下，即會關閉。', '마이크가 켜져 있습니다. 2초 동안 말이 없거나 다시 탭하면 꺼집니다.'],
  quietOff: ['The microphone turned off after 2 seconds of quiet.', '2秒間声がなかったので、マイクをオフにしました。', '2秒没有声音，麦克风已关闭。', '2秒沒有聲音，麥克風已關閉。', '2초 동안 말이 없어 마이크를 껐습니다.'],
  away: ['The other device isn’t connected.', '相手の端末とつながっていません。', '未连接到对方的设备。', '未連線到對方的裝置。', '상대방 기기와 연결되어 있지 않습니다.'],
  reconnecting: ['Reconnecting…', '再接続しています…', '正在重新连接…', '正在重新連線…', '다시 연결하는 중…'],
  failed: ['Couldn’t translate this line.', '翻訳できませんでした。', '这句话未能翻译。', '這句話未能翻譯。', '번역하지 못했습니다.'],
  mic: ['The microphone is blocked. Allow it in the browser’s settings, then try again.', 'マイクを使えません。ブラウザの設定でマイクを許可してから、もう一度お試しください。', '无法使用麦克风。请在浏览器设置中允许使用麦克风，然后重试。', '無法使用麥克風。請在瀏覽器設定中允許使用麥克風，然後再試一次。', '마이크를 사용할 수 없습니다. 브라우저 설정에서 마이크를 허용한 뒤 다시 시도해 주세요.'],
  idle: ['Paused after 10 minutes with no speech.', '10分間会話がなかったため、マイクを止めました。', '10分钟没有人说话，麦克风已关闭。', '10分鐘沒有人說話，麥克風已關閉。', '10분 동안 대화가 없어 마이크를 껐습니다.'],
  service: ['Transcription isn’t working right now. Wait a moment, then try again.', '今、音声を文字にできません。少し待ってから、もう一度お試しください。', '暂时无法转写语音。请稍后再试。', '暫時無法轉寫語音。請稍後再試。', '지금은 음성을 인식할 수 없습니다. 잠시 후 다시 시도해 주세요.'],
  ended: ['This conversation has ended.', 'この会話は終了しました。', '这次对话已结束。', '這次對話已結束。', '대화가 종료되었습니다.'],
  full: ['Two devices are already in this conversation.', 'この会話には、すでに2台の端末が参加しています。', '已有两台设备加入了这次对话。', '已有兩台裝置加入了這次對話。', '이미 두 대의 기기가 이 대화에 참여하고 있습니다.'],
  elsewhere: ['This conversation is open in another tab.', 'この会話は別のタブで開かれています。', '这次对话已在另一个标签页中打开。', '這次對話已在另一個分頁中開啟。', '이 대화가 다른 탭에서 열려 있습니다.'],
  sessionEnded: ['The session has ended. It’s saved in Sessions.', '会話を終了しました。履歴に保存されています。', '对话已结束，已保存在记录中。', '對話已結束，已保存在紀錄中。', '대화가 종료되었습니다. 기록에 저장되어 있습니다.'],

  // Problems
  tryAgain: ['Try again', '再試行', '重试', '重試', '다시 시도'],
  interrupted: ['The translation was interrupted.', '翻訳が途中で止まりました。', '翻译中断了。', '翻譯中斷了。', '번역이 중단되었습니다.'],
  serverSilent: ['Tsuyaku’s server isn’t answering.', 'Tsuyakuのサーバーが応答しません。', 'Tsuyaku 的服务器没有响应。', 'Tsuyaku 的伺服器沒有回應。', 'Tsuyaku 서버가 응답하지 않습니다.'],
  cantReachServer: ['Couldn’t reach Tsuyaku’s server. Check the connection, then refresh the page.', 'Tsuyakuのサーバーに接続できませんでした。接続を確認して、ページを再読み込みしてください。', '无法连接到 Tsuyaku 的服务器。请检查网络，然后刷新页面。', '無法連線到 Tsuyaku 的伺服器。請檢查網路，然後重新整理頁面。', 'Tsuyaku 서버에 연결할 수 없습니다. 연결 상태를 확인한 뒤 페이지를 새로 고치세요.'],
  reconnectingTalk: [
    (why) => `Reconnecting. Keep talking and it will catch up. (${why})`,
    (why) => `再接続しています。そのまま話し続けて大丈夫です。（${why}）`,
    (why) => `正在重新连接。可以继续说，稍后会补上。（${why}）`,
    (why) => `正在重新連線。可以繼續說，稍後會補上。（${why}）`,
    (why) => `다시 연결하는 중입니다. 계속 말씀하셔도 나중에 반영됩니다. (${why})`,
  ],
  micBlocked: ['The browser is blocking the microphone. Allow it from the icon in the address bar, then press the microphone again.', 'ブラウザがマイクをブロックしています。アドレスバーのアイコンから許可して、もう一度マイクを押してください。', '浏览器阻止了麦克风。请通过地址栏中的图标允许使用，然后再按一下麦克风。', '瀏覽器封鎖了麥克風。請透過網址列中的圖示允許使用，然後再按一下麥克風。', '브라우저가 마이크를 차단하고 있습니다. 주소창의 아이콘에서 허용한 뒤 마이크를 다시 누르세요.'],
  noMic: ['No microphone found. Plug one in, then press the microphone again.', 'マイクが見つかりません。マイクをつないでから、もう一度押してください。', '找不到麦克风。请连接麦克风后再按一下。', '找不到麥克風。請連接麥克風後再按一下。', '마이크를 찾을 수 없습니다. 마이크를 연결한 뒤 다시 누르세요.'],
  micBusy: ['Another app is using the microphone. Close it, then press the microphone again.', '別のアプリがマイクを使っています。そのアプリを閉じてから、もう一度マイクを押してください。', '另一个应用正在使用麦克风。请关闭它，然后再按一下麦克风。', '另一個應用程式正在使用麥克風。請關閉它，然後再按一下麥克風。', '다른 앱이 마이크를 사용하고 있습니다. 그 앱을 닫은 뒤 마이크를 다시 누르세요.'],
  needHttps: ['Browsers only allow the microphone on localhost or an https address.', 'ブラウザでマイクが使えるのは、localhost か https のアドレスだけです。', '浏览器只允许在 localhost 或 https 地址上使用麦克风。', '瀏覽器只允許在 localhost 或 https 網址上使用麥克風。', '브라우저는 localhost나 https 주소에서만 마이크를 허용합니다.'],
  micFailed: [(why) => `Couldn’t start the microphone: ${why}`, (why) => `マイクを起動できませんでした：${why}`, (why) => `无法启动麦克风：${why}`, (why) => `無法啟動麥克風：${why}`, (why) => `마이크를 시작하지 못했습니다: ${why}`],
  micUnplugged: ['The microphone was disconnected.', 'マイクの接続が切れました。', '麦克风已断开。', '麥克風已中斷連線。', '마이크 연결이 끊어졌습니다.'],
  transcriptionServer: ['the transcription server', '文字起こしサーバー', '转写服务器', '轉寫伺服器', '음성 인식 서버'],
  simpler: [
    (who, why) => `${who} refused the preferred settings, so this is trying simpler ones. (${why})`,
    (who, why) => `${who}が希望の設定を受け付けなかったため、簡単な設定で試しています。（${why}）`,
    (who, why) => `${who} 不接受首选设置，正在改用较简单的设置。（${why}）`,
    (who, why) => `${who} 不接受首選設定，正在改用較簡單的設定。（${why}）`,
    (who, why) => `${who}에서 기본 설정을 받지 않아 더 간단한 설정으로 시도합니다. (${why})`,
  ],
  refusedConnection: [(who, why) => `${who} refused the connection: ${why}`, (who, why) => `${who}に接続を拒否されました：${why}`, (who, why) => `${who} 拒绝了连接：${why}`, (who, why) => `${who} 拒絕了連線：${why}`, (who, why) => `${who}에서 연결을 거부했습니다: ${why}`],
  lostConnection: [(who) => `Lost the connection to ${who}.`, (who) => `${who}との接続が切れました。`, (who) => `与 ${who} 的连接已断开。`, (who) => `與 ${who} 的連線已中斷。`, (who) => `${who} 연결이 끊어졌습니다.`],
  keyRejected: [(who, why) => `${who} rejected the key: ${why}`, (who, why) => `${who}がキーを受け付けませんでした：${why}`, (who, why) => `${who} 拒绝了密钥：${why}`, (who, why) => `${who} 拒絕了金鑰：${why}`, (who, why) => `${who}에서 키를 거부했습니다: ${why}`],
  noCredit: [(who) => `Your ${who} account is out of credit.`, (who) => `${who}のアカウントのクレジットがなくなりました。`, (who) => `您的 ${who} 账户额度已用完。`, (who) => `您的 ${who} 帳戶額度已用完。`, (who) => `${who} 계정의 크레딧이 모두 소진되었습니다.`],
  acceptTerms: ['Accept the Scribe terms in your ElevenLabs dashboard, then try again.', 'ElevenLabsのダッシュボードでScribeの利用規約に同意してから、もう一度お試しください。', '请在 ElevenLabs 控制台中接受 Scribe 条款，然后重试。', '請在 ElevenLabs 控制台中接受 Scribe 條款，然後再試一次。', 'ElevenLabs 대시보드에서 Scribe 약관에 동의한 뒤 다시 시도하세요.'],

  // From the server, by code
  err_missingKey: [
    (name, local) => (local ? `Add ${name} to the .env file, then restart Tsuyaku.` : `${name} isn’t set up yet. Run: npx wrangler secret put ${name}`),
    (name, local) => (local ? `.env ファイルに ${name} を追加して、Tsuyakuを再起動してください。` : `${name} がまだ設定されていません。次を実行してください：npx wrangler secret put ${name}`),
    (name, local) => (local ? `请把 ${name} 添加到 .env 文件，然后重新启动 Tsuyaku。` : `还没有设置 ${name}。请运行：npx wrangler secret put ${name}`),
    (name, local) => (local ? `請把 ${name} 加到 .env 檔案，然後重新啟動 Tsuyaku。` : `還沒有設定 ${name}。請執行：npx wrangler secret put ${name}`),
    (name, local) => (local ? `.env 파일에 ${name}을(를) 추가한 뒤 Tsuyaku를 다시 시작하세요.` : `${name}이(가) 아직 설정되지 않았습니다. 다음을 실행하세요: npx wrangler secret put ${name}`),
  ],
  err_unreachable: [(who) => `Couldn’t reach ${who}. Check the internet connection.`, (who) => `${who}に接続できませんでした。インターネット接続を確認してください。`, (who) => `无法连接到 ${who}。请检查网络连接。`, (who) => `無法連線到 ${who}。請檢查網路連線。`, (who) => `${who}에 연결할 수 없습니다. 인터넷 연결을 확인하세요.`],
  err_refusedKey: [(who, why) => `${who} refused the API key: ${why}`, (who, why) => `${who}がAPIキーを受け付けませんでした：${why}`, (who, why) => `${who} 拒绝了 API 密钥：${why}`, (who, why) => `${who} 拒絕了 API 金鑰：${why}`, (who, why) => `${who}에서 API 키를 거부했습니다: ${why}`],
  err_unavailable: [(who, why) => `${who} isn’t available right now: ${why}`, (who, why) => `${who}は今使えません：${why}`, (who, why) => `${who} 暂时无法使用：${why}`, (who, why) => `${who} 暫時無法使用：${why}`, (who, why) => `지금은 ${who} 서비스를 쓸 수 없습니다: ${why}`],
  err_noTranslationKey: ['No translation key is set up yet.', '翻訳のキーがまだ設定されていません。', '还没有设置翻译密钥。', '還沒有設定翻譯金鑰。', '번역 키가 아직 설정되지 않았습니다.'],
  err_slow: [(who) => `${who} took too long to answer.`, (who) => `${who}の応答に時間がかかりすぎました。`, (who) => `${who} 响应时间过长。`, (who) => `${who} 回應時間過長。`, (who) => `${who} 응답이 너무 오래 걸렸습니다.`],
  err_declined: ['Claude declined to translate this line. Try another model in Settings.', 'Claudeがこの行の翻訳を断りました。設定で別のモデルを選んでください。', 'Claude 拒绝翻译这句话。请在设置中换一个模型。', 'Claude 拒絕翻譯這句話。請在設定中換一個模型。', 'Claude가 이 문장의 번역을 거절했습니다. 설정에서 다른 모델을 선택해 보세요.'],
  err_customSlow: ['The transcription server took too long to answer.', '文字起こしサーバーの応答に時間がかかりすぎました。', '转写服务器响应时间过长。', '轉寫伺服器回應時間過長。', '음성 인식 서버의 응답이 너무 오래 걸렸습니다.'],
  err_customUnreachable: ['Couldn’t reach the transcription server.', '文字起こしサーバーに接続できませんでした。', '无法连接到转写服务器。', '無法連線到轉寫伺服器。', '음성 인식 서버에 연결할 수 없습니다.'],
  err_customRefused: [(who, why) => `The transcription server refused: ${why}`, (who, why) => `文字起こしサーバーに拒否されました：${why}`, (who, why) => `转写服务器拒绝了请求：${why}`, (who, why) => `轉寫伺服器拒絕了請求：${why}`, (who, why) => `음성 인식 서버에서 거부했습니다: ${why}`],
  err_noCustom: ['No custom transcription server is set up.', 'カスタムの文字起こしサーバーが設定されていません。', '还没有设置自定义转写服务器。', '還沒有設定自訂轉寫伺服器。', '사용자 지정 음성 인식 서버가 설정되지 않았습니다.'],

  // Signing in
  signInTitle: ['Sign in to Tsuyaku', 'Tsuyakuにサインイン', '登录 Tsuyaku', '登入 Tsuyaku', 'Tsuyaku 로그인'],
  password: ['Password', 'パスワード', '密码', '密碼', '비밀번호'],
  signIn: ['Sign in', 'サインイン', '登录', '登入', '로그인'],
  wrongPassword: ['That password isn’t right.', 'パスワードが違います。', '密码不正确。', '密碼不正確。', '비밀번호가 맞지 않습니다.'],
  noPassword: [ // the command goes where {command} is
    'There is no password yet. On your PC, run {command} and choose one of 12 characters or more.',
    'パスワードがまだありません。PCで {command} を実行し、12文字以上のパスワードを決めてください。',
    '还没有设置密码。请在电脑上运行 {command}，并设置至少 12 个字符的密码。',
    '還沒有設定密碼。請在電腦上執行 {command}，並設定至少 12 個字元的密碼。',
    '아직 비밀번호가 없습니다. PC에서 {command} 을(를) 실행하고 12자 이상의 비밀번호를 정하세요.',
  ],
  joinSomeone: ['Join someone’s conversation', '会話に参加する', '加入对话', '加入對話', '대화에 참여하기'],
};

export const WORDS = Object.fromEntries(LANGS.map((lang, i) => [lang, Object.fromEntries(Object.entries(TEXT).map(([key, all]) => [key, all[i]]))]));

let current = 'en';

/** The language the app speaks from now on. */
export function setLanguage(lang) {
  current = WORDS[lang] ? lang : 'en';
}
export const language = () => current;

/** A phrase in the current language. Phrases with gaps take what goes in them. */
export function t(key, ...args) {
  const phrase = WORDS[current][key] ?? WORDS.en[key];
  if (typeof phrase === 'function') return phrase(...args);
  return phrase ?? key;
}

/** A phrase with a gap like {address}, as pieces either side of an element. */
export function around(key, gap, element) {
  const [before, after = ''] = t(key).split(`{${gap}}`);
  return [before, element, after];
}

/** A server's error, in the current language when it came with a code. */
export function sayError({ error, code, who, detail, local }) {
  const phrase = code && WORDS[current][`err_${code}`];
  if (!phrase) return error;
  return typeof phrase === 'function' ? phrase(who, code === 'missingKey' ? local : detail) : phrase;
}

/** The language of the device's own settings, if it's one of these. */
export function deviceLanguage(list = globalThis.navigator?.languages ?? []) {
  for (const tag of list) {
    const lower = tag.toLowerCase();
    if (/^zh-(tw|hk|mo|hant)/.test(lower)) return 'zh-Hant';
    const code = lower.split('-')[0];
    if (WORDS[code]) return code;
  }
  return 'en';
}
