/**
 * ============================================================
 * LINE Bot「バグ相談AI × 自分のことばの鏡」
 * （大切にしたいもの＆明るい実体験の引き出し ＋ 6往復区切り ＋ 質問ペア表示版）
 * ============================================================
 */
const CONFIG = {
  // 短い会話用（無料枠が広く超高速なモデルを優先・混雑時は自動リレー）
  CHAT_MODELS: ['gemini-3.5-flash-lite', 'gemini-3.6-flash', 'gemini-4-hydrogen'],

  CHECKPOINT_TURN: 6,        // 区切りの声かけ＆「自分の言葉を見る」ボタンを出し始める往復数
  MAX_TURNS: 14,             // 続きを話した場合の安全上限（14往復目で自動カード表示）
  DAILY_API_CALL_LIMIT: 300, // 1日あたりのGemini呼び出し上限ブレーカー
  COOLDOWN_SECONDS: 2,       // 連打防止クールダウン（秒）
  BUSY_TTL_SECONDS: 120,     // 同一ユーザーの処理中フラグの有効期間（秒）。異常終了時の自動解除用

  // 案内文を変更したら、この日付も変える。変えると、全員に同意を取り直す
  CONSENT_VERSION: '2026-12-14',
  // 案内文の「削除の依頼先」に表示する文。運用に合わせて書き換える
  CONTACT_LABEL: '紹介ツイートのアカウントへのDM',

  SHEETS: {
    CONSENTS: 'Consents',
    PERSONAS: 'Personas',
    SESSIONS: 'Sessions',
    LOGS: 'ConversationLogs',
    MIRRORS: 'MirrorNotes',
    FEEDBACKS: 'Feedbacks'
  }
};

const OPENING_CHOICES = [
  'やりたいことがわからない',
  '自分に何が向いてるか謎',
  '将来なんとなく不安',
  '周りと比べて焦っちゃう',
  'なんとなくやる気が出ない',
  '人間関係ちょっと疲れた',
  'このままでいいのか迷う',
  '失敗したくなくて選べない'
];

const MIRROR_TRIGGER_WORDS = [
  '🪞 ここまでの「自分の言葉」を見る',
  '自分の言葉を見る',
  'ことばを見る'
];

const CONTINUE_CHAT_WORDS = [
  '💬 このまま会話を続ける',
  'このまま会話を続ける'
];

const FINISH_TO_FEEDBACK_WORDS = [
  '✉️ ここで終えて感想を送る',
  'ここで終えて感想を送る'
];

const RESET_WORDS = [
  '🔄 べつの話題ではじめる',
  'リセット',
  'もう一回',
  'スタート',
  '最初から'
];

const CONSENT_AGREE_WORDS = [
  '✅ 同意して始める',
  '同意して始める'
];

const CONSENT_DECLINE_WORDS = [
  '同意しない'
];

const SHORT_BACKCHANNELS = [
  'うん', 'はい', 'ええ', 'そう', 'たしかに', 'なるほど', 'うーん', 'んー', 'わからない', 'さあ'
];

/** やさしい話し言葉の勘違いキャラ設定 */
const EASY_PERSONA_OVERRIDES = {
  P01: {
    persona_name: '世界を牛耳るボス',
    extreme_axis: 'みんなの上に立って勝ちたい',
    profile_prompt: '相手を「1万人の子分をひきいて、世界のトップに立ちたいボス」だと勘違いしている。',
    escalation_hook: 'じゃあ毎朝5時に起きて、300人にダメ出しする毎日でもいいんだ？'
  },
  P02: {
    persona_name: '毎晩パーティーの大金持ち',
    extreme_axis: 'お金とノリと派手な人づきあい',
    profile_prompt: '相手を「毎晩50人とパーティーしながら、100億円かせぎたいパリピ社長」だと勘違いしている。',
    escalation_hook: 'じゃあ毎日知らない人50人とハイタッチして、貯金ゼロで勝負したいんだ？'
  },
  P03: {
    persona_name: '山奥でひとり暮らしの仙人',
    extreme_axis: 'だれとも関わらず一人で生きる',
    profile_prompt: '相手を「スマホも友達もぜんぶ捨てて、山奥でずっと一人で暮らしたい仙人」だと勘違いしている。',
    escalation_hook: 'じゃあこれから10年だれとも一言もしゃべらない生活がいちばん幸せ？'
  },
  P04: {
    persona_name: '感情ゼロのお仕事ロボット',
    extreme_axis: 'ムダなし・休みなし・感情なし',
    profile_prompt: '相手を「おしゃべりや寄り道が大嫌いで、毎日ロボットみたいに働きたい人」だと勘違いしている。',
    escalation_hook: 'じゃあ趣味も休憩もぜんぶやめて、毎日16時間おなじ作業だけしたいってこと？'
  },
  P05: {
    persona_name: '全国民のアイドルスター',
    extreme_axis: 'いつでもみんなに注目されたい',
    profile_prompt: '相手を「テレビやSNSで毎日1万人にキャーキャー言われたいスーパースター」だと勘違いしている。',
    escalation_hook: 'じゃあ24時間カメラで撮られて、休みゼロで目立ち続けたいんだ？'
  }
};

/** 会話ターン用スキーマ（超短文 25〜55文字 ＋ 生の言葉の切り出し） */
const TURN_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    reply: {
      type: 'STRING',
      description: 'LINEの短い返事（25〜55文字以内・1〜2文まで。中学生が友達と話すようなやさしい明るい話し言葉。AIが勝手に結論をまとめないこと。半角ダブルクォート禁止）'
    },
    is_correction: { type: 'BOOLEAN', description: '相手が否定・訂正したり自分の感覚や体験を話したか' },
    correction_type: {
      type: 'STRING',
      enum: ['direct_denial', 'soft_redirect', 'playing_along', 'neutral']
    },
    raw_user_phrase: {
      type: 'STRING',
      description: '相手の今回の発言から、本人が大事にしたい感覚や体験が出ている部分を【1文字も変えずにそのまま】切り出した文字列（「うん」等の相槌だけなら空文字）'
    }
  },
  required: ['reply', 'is_correction', 'correction_type', 'raw_user_phrase']
};

/**
 * ============================================================
 * LINE Webhook エントリーポイント
 * ============================================================
 */
function doPost(e) {
  if (!e || !e.postData || !e.postData.contents) {
    return ContentService.createTextOutput('OK');
  }

  const data = JSON.parse(e.postData.contents);
  const events = data.events;
  if (!events || events.length === 0) {
    return ContentService.createTextOutput('OK');
  }

  events.forEach(event => {
    const cache = CacheService.getScriptCache();
    if (event.webhookEventId) {
      if (cache.get('ev_' + event.webhookEventId)) return;
      cache.put('ev_' + event.webhookEventId, '1', 60);
    }

    const replyToken = event.replyToken;
    const userId = event.source && event.source.userId;
    if (!replyToken || !userId) return;

    // 同じユーザーの処理が走っている間は、次のイベントを処理しない。
    // 処理中に2通目が来ると、同じセッション行を2つの処理が読み、current_turn が二重に進むため。
    if (!acquireUserBusy_(userId)) {
      try {
        replyLineMessage_(replyToken, [{
          type: 'text',
          text: 'ごめん、まだ前のメッセージを考え中！少し待ってからもう一回送ってね🙏'
        }]);
      } catch (_) {}
      return;
    }

    try {
      if (event.type === 'follow') {
        if (hasConsent_(userId)) {
          const session = startSession(userId);
          replyLineMessage_(replyToken, [buildOpeningMessage_(session.reply)]);
        } else {
          replyLineMessage_(replyToken, buildConsentMessages_());
        }
        return;
      }

      if (event.type === 'message' && event.message.type === 'text') {
        const text = String(event.message.text || '').trim();
        if (!text) return;

        // 同意の確認。同意前の発言は、保存も、AIへの送信もしない
        if (CONSENT_DECLINE_WORDS.indexOf(text) !== -1) {
          replyLineMessage_(replyToken, [{
            type: 'text',
            text: 'わかりました。同意がないと使えないので、ここで終わります。会話の内容は何も保存していません。\n気が変わったら、いつでも「同意して始める」と送ってください。'
          }]);
          return;
        }
        if (CONSENT_AGREE_WORDS.indexOf(text) !== -1) {
          recordConsent_(userId);
          const session = startSession(userId);
          replyLineMessage_(replyToken, [
            { type: 'text', text: '同意を受け取りました。ありがとう！' },
            buildOpeningMessage_(session.reply)
          ]);
          return;
        }
        if (!hasConsent_(userId)) {
          replyLineMessage_(replyToken, buildConsentMessages_());
          return;
        }

        // ①「べつの話題ではじめる／スタート」系コマンド（API消費ゼロ）
        if (RESET_WORDS.indexOf(text) !== -1) {
          const session = startSession(userId);
          replyLineMessage_(replyToken, [buildOpeningMessage_(session.reply)]);
          return;
        }

        // 連打防止クールダウン。
        // シートを読む前に判定して、無視するメッセージで全件読み込みが走らないようにする。
        // ボタン系コマンドと感想入力はクールダウンの対象外にする。
        const isButtonCommand =
          CONTINUE_CHAT_WORDS.indexOf(text) !== -1 ||
          FINISH_TO_FEEDBACK_WORDS.indexOf(text) !== -1 ||
          MIRROR_TRIGGER_WORDS.indexOf(text) !== -1;
        const cooldownKey = 'cd_' + userId;
        if (!isButtonCommand && cache.get(cooldownKey)) return;

        const activeSession = getActiveSession_(userId);
        if (!activeSession) {
          const session = startSession(userId);
          replyLineMessage_(replyToken, [buildOpeningMessage_(session.reply)]);
          return;
        }

        // ②「このまま会話を続ける」ボタン（API消費ゼロで明るい体験・大事なことへつなぐ一言を返す）
        if (CONTINUE_CHAT_WORDS.indexOf(text) !== -1) {
          if (Number(activeSession.current_turn) >= CONFIG.MAX_TURNS) {
            const session = startSession(userId);
            replyLineMessage_(replyToken, [
              { type: 'text', text: 'このノートのページがいっぱいになったので、新しいページを開くね！✨' },
              buildOpeningMessage_(session.reply)
            ]);
            return;
          }
          if (activeSession.current_phase === 'FEEDBACK_WAIT') {
            updateSessionRow_(activeSession.rowIndex, { current_phase: 'PHASE_2_EXPLORE', updated_at: new Date() });
          }
          replyLineMessage_(replyToken, [{
            type: 'text',
            text: 'うんうん、続きを話そう！✨\nいま並んだ自分の言葉を見て、「やっぱりこれ大事にしたいな」って思ったことや、ふと思い出した楽しかった場面ってある？'
          }]);
          return;
        }

        // ③「ここで終えて感想を送る」ボタン（API消費ゼロで感想受付モードへ）
        if (FINISH_TO_FEEDBACK_WORDS.indexOf(text) !== -1) {
          updateSessionRow_(activeSession.rowIndex, { current_phase: 'FEEDBACK_WAIT', updated_at: new Date() });
          replyLineMessage_(replyToken, [buildFeedbackPromptMessage_()]);
          return;
        }

        // ④ 感想待ち（FEEDBACK_WAIT）中のテキストは感想として保存（API消費ゼロ）
        if (activeSession.current_phase === 'FEEDBACK_WAIT') {
          saveUserFeedback_(activeSession, text);
          replyLineMessage_(replyToken, [buildFeedbackThanksMessage_()]);
          return;
        }

        // ⑤「ここまでの自分の言葉を見る」ボタン（セッションは終わらせず、途中経過カードを表示・API消費ゼロ）
        if (MIRROR_TRIGGER_WORDS.indexOf(text) !== -1) {
          const wordPairs = buildWordPairsFromSession_(activeSession, null, false);
          replyLineMessage_(replyToken, [buildOwnWordsCardFlex_(wordPairs)]);
          return;
        }

        cache.put(cooldownKey, '1', CONFIG.COOLDOWN_SECONDS);

        showLoadingAnimation_(userId);
        const result = handleUserTurn(activeSession.session_id, text);
        replyLineMessage_(replyToken, buildTurnLineMessages_(result));
      }
    } catch (err) {
      console.error(err);
      const msg = (err && err.message) ? err.message : String(err);
      const isOverload = msg.indexOf('503') !== -1 || msg.indexOf('429') !== -1;
      try {
        replyLineMessage_(replyToken, [{
          type: 'text',
          text: isOverload
            ? '⏳ いま回線がちょっと混んでるみたい！5秒くらい置いて、もう一回送ってみて🙏'
            : msg
        }]);
      } catch (_) {}
    } finally {
      releaseUserBusy_(userId);
    }
  });

  return ContentService.createTextOutput('OK');
}

/**
 * 同じユーザーの処理中フラグを立てる。すでに立っていれば false を返す。
 * 確認と設定の間に別の実行が割り込まないよう、スクリプトロックの中で行う。
 */
function acquireUserBusy_(userId) {
  const cache = CacheService.getScriptCache();
  const key = 'busy_' + userId;
  const lock = LockService.getScriptLock();
  lock.waitLock(5000);
  try {
    if (cache.get(key)) return false;
    cache.put(key, '1', CONFIG.BUSY_TTL_SECONDS);
    return true;
  } finally {
    lock.releaseLock();
  }
}

function releaseUserBusy_(userId) {
  CacheService.getScriptCache().remove('busy_' + userId);
}

/**
 * ============================================================
 * 利用前の同意（案内文・同意ボタン・同意の記録）
 * ============================================================
 */
function buildConsentNoticeText_() {
  return [
    '【はじめる前に読んでください】',
    'このBotは試作版です。使う前に、次の内容を確認してください。',
    '',
    '■ 保存する内容',
    '・あなたが送ったメッセージ',
    '・Botの返事',
    '・最後に送る感想',
    '・LINEのユーザーID（LINEの名前やアイコンは取得しません）',
    '',
    '■ 使う目的',
    'Botの改善にだけ使います。',
    '',
    '■ 見る人',
    '作成者だけです。',
    '',
    '■ Googleへの送信',
    '返事を作るために、あなたのメッセージをGoogleのAI（Gemini API）へ送ります。取り扱いはGoogleの規約に従います。',
    '',
    '■ 書かないでください',
    '名前、住所、電話番号、学校名、勤務先など、個人が特定される情報は書かないでください。',
    '',
    '■ 対象年齢',
    '13歳以上の方向けです。',
    '',
    '■ 保存した内容の削除',
    '削除したいときは、' + CONFIG.CONTACT_LABEL + 'で連絡してください。',
    '',
    '■ つらいときは',
    '話していて気持ちが重くなったら、専門の窓口に相談してください。',
    'よりそいホットライン 0120-279-338（24時間・無料）'
  ].join('\n');
}

function buildConsentMessages_() {
  return [
    { type: 'text', text: buildConsentNoticeText_() },
    {
      type: 'text',
      text: '上の内容に同意して、はじめますか？',
      quickReply: {
        items: [
          { type: 'action', action: { type: 'message', label: '✅ 同意して始める', text: '✅ 同意して始める' } },
          { type: 'action', action: { type: 'message', label: '同意しない', text: '同意しない' } }
        ]
      }
    }
  ];
}

function getConsentSheet_() {
  const ss = getSpreadsheet_();
  let sheet = ss.getSheetByName(CONFIG.SHEETS.CONSENTS);
  if (!sheet) {
    sheet = ss.insertSheet(CONFIG.SHEETS.CONSENTS);
    sheet.appendRow(['user_id', 'consent_version', 'consented_at']);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

/** 現在の案内文のバージョンに同意済みなら true */
function hasConsent_(userId) {
  const sheet = getConsentSheet_();
  const last = sheet.getLastRow();
  if (last < 2) return false;
  const matches = sheet.getRange(2, 1, last - 1, 1)
    .createTextFinder(userId)
    .matchEntireCell(true)
    .findAll();
  return matches.some(cell => {
    const version = sheet.getRange(cell.getRow(), 2).getValue();
    return String(version) === CONFIG.CONSENT_VERSION;
  });
}

function recordConsent_(userId) {
  if (hasConsent_(userId)) return;
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    getConsentSheet_().appendRow([userId, CONFIG.CONSENT_VERSION, new Date()]);
  } finally {
    lock.releaseLock();
  }
}

/**
 * ============================================================
 * セッション・ターン進行・質問＆本人の言葉ペア抽出ロジック
 * ============================================================
 */
function startSession(userId) {
  const persona = pickRandomPersona_(userId);
  const sessionId = Utilities.getUuid();
  const now = new Date();

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const openSessions = getAllRowsAsObjects_(CONFIG.SHEETS.SESSIONS)
      .filter(s => s.user_id === userId && s.current_phase !== 'DONE');
    openSessions.forEach(s => {
      updateSessionRow_(s.rowIndex, { current_phase: 'DONE', updated_at: now });
    });

    getSheet_(CONFIG.SHEETS.SESSIONS).appendRow([
      sessionId, userId, persona.persona_id, 0, 0, 'INIT', 'neutral', now, now
    ]);
  } finally {
    lock.releaseLock();
  }

  return {
    sessionId: sessionId,
    reply: '答えがないモヤモヤって、言葉にするのむずかしいよね。\nいま頭にあるのに一番近いボタンを押すか、ひとこと送ってみて👇\n（※試作テスト中なので個人情報は書かずに遊んでね）'
  };
}

function handleUserTurn(sessionId, userMessage) {
  const session = getSessionById_(sessionId);
  const nextTurn = Number(session.current_turn) + 1;

  // 最大安全上限（14往復）に達したら、今回の言葉も含めてカード＋感想案内を出して区切る（API消費ゼロ）
  if (nextTurn >= CONFIG.MAX_TURNS) {
    const wordPairs = buildWordPairsFromSession_(session, userMessage, true);
    return {
      turn: nextTurn,
      phase: 'FEEDBACK_WAIT',
      isAutoCeiling: true,
      persona: normalizePersona_(getPersonaById_(session.persona_id)),
      reply: '',
      wordPairs: wordPairs
    };
  }

  const persona = normalizePersona_(getPersonaById_(session.persona_id));
  const logs = getLogsBySessionId_(sessionId);
  const nextPhase = (nextTurn <= 2) ? 'PHASE_1_GLITCH' : 'PHASE_2_EXPLORE';

  const systemPrompt = buildSystemPrompt_(nextPhase, nextTurn, session, persona, logs);
  const contents = buildGeminiContents_(logs, userMessage);
  const aiResult = callGeminiJson_(systemPrompt, contents, TURN_RESPONSE_SCHEMA);

  const verifiedPhrase = extractVerifiedOwnPhrase_(userMessage, aiResult.raw_user_phrase, nextTurn);

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const now = new Date();
    const newCorrectionCount = Number(session.correction_count) + (aiResult.is_correction ? 1 : 0);

    getSheet_(CONFIG.SHEETS.LOGS).appendRow([
      Utilities.getUuid(),
      sessionId,
      nextTurn,
      nextPhase,
      userMessage,
      aiResult.reply,
      Boolean(aiResult.is_correction),
      aiResult.correction_type,
      verifiedPhrase,
      '',
      Math.min(95, 15 + nextTurn * 12),
      now
    ]);

    updateSessionRow_(session.rowIndex, {
      current_turn: nextTurn,
      correction_count: newCorrectionCount,
      current_phase: nextPhase,
      last_correction_type: aiResult.correction_type,
      updated_at: now
    });

    return {
      turn: nextTurn,
      phase: nextPhase,
      isAutoCeiling: false,
      persona: persona,
      reply: aiResult.reply,
      wordPairs: null
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * 「どんなAIの問いかけで → どんな本人の言葉が出てきたか」のペア配列を生成（API消費ゼロ）
 */
function buildWordPairsFromSession_(session, extraFinalUserMsg, moveToFeedbackWait) {
  const persona = normalizePersona_(getPersonaById_(session.persona_id));
  const logs = getLogsBySessionId_(session.session_id);
  const now = new Date();
  const pairs = [];
  const seenQuotes = {};

  logs.forEach((log, idx) => {
    const quote = String(log.raw_user_phrase || '').trim();
    if (!quote || seenQuotes[quote]) return;

    const triggerQuestion = (idx === 0)
      ? 'いま頭にあるモヤモヤは？'
      : String(logs[idx - 1].ai_reply || '会話の中で');

    seenQuotes[quote] = true;
    pairs.push({
      question: triggerQuestion,
      quote: quote
    });
  });

  const nextTurn = Number(session.current_turn) + (extraFinalUserMsg ? 1 : 0);
  if (extraFinalUserMsg) {
    const finalPhrase = extractVerifiedOwnPhrase_(extraFinalUserMsg, '', nextTurn);
    if (finalPhrase && !seenQuotes[finalPhrase]) {
      const prevQuestion = logs.length ? String(logs[logs.length - 1].ai_reply || '会話の中で') : 'いま頭にあるモヤモヤは？';
      seenQuotes[finalPhrase] = true;
      pairs.push({
        question: prevQuestion,
        quote: finalPhrase
      });
    }
  }

  if (pairs.length === 0) {
    logs.forEach((log, idx) => {
      const raw = String(log.user_message || '').trim();
      if (!raw || MIRROR_TRIGGER_WORDS.indexOf(raw) !== -1 || seenQuotes[raw]) return;
      const q = (idx === 0) ? '最初に選んだモヤモヤ' : String(logs[idx - 1].ai_reply || '会話の中で');
      seenQuotes[raw] = true;
      pairs.push({ question: q, quote: raw });
    });
    if (pairs.length === 0) {
      pairs.push({ question: '会話の中で', quote: extraFinalUserMsg || 'まだ言葉になる前のモヤモヤ' });
    }
  }

  const displayPairs = pairs.slice(-6);
  const summaryText = displayPairs.map(p => `Q:${p.question} →「${p.quote}」`).join(' ／ ');

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    if (extraFinalUserMsg) {
      getSheet_(CONFIG.SHEETS.LOGS).appendRow([
        Utilities.getUuid(),
        session.session_id,
        nextTurn,
        'PHASE_3_MIRROR',
        extraFinalUserMsg,
        summaryText,
        false,
        'neutral',
        extractVerifiedOwnPhrase_(extraFinalUserMsg, '', nextTurn),
        '',
        100,
        now
      ]);
    }

    getSheet_(CONFIG.SHEETS.MIRRORS).appendRow([
      Utilities.getUuid(),
      session.session_id,
      session.user_id,
      persona.persona_name,
      JSON.stringify(displayPairs),
      summaryText,
      moveToFeedbackWait ? '上限到達まとめ' : '途中しおり閲覧',
      now
    ]);

    if (moveToFeedbackWait) {
      updateSessionRow_(session.rowIndex, {
        current_turn: nextTurn,
        current_phase: 'FEEDBACK_WAIT',
        updated_at: now
      });
    }
  } finally {
    lock.releaseLock();
  }

  return displayPairs;
}

function extractVerifiedOwnPhrase_(userMessage, aiCandidate, turn) {
  const msg = String(userMessage || '').trim();
  if (!msg) return '';
  if (turn === 1 && OPENING_CHOICES.indexOf(msg) !== -1) return '';
  if (MIRROR_TRIGGER_WORDS.indexOf(msg) !== -1) return '';
  if (CONTINUE_CHAT_WORDS.indexOf(msg) !== -1) return '';
  if (FINISH_TO_FEEDBACK_WORDS.indexOf(msg) !== -1) return '';
  if (SHORT_BACKCHANNELS.indexOf(msg) !== -1 || msg.length <= 2) return '';

  const cand = String(aiCandidate || '').trim();
  if (cand.length >= 4 && msg.indexOf(cand) !== -1 && SHORT_BACKCHANNELS.indexOf(cand) === -1) {
    return cand;
  }
  return msg;
}

function saveUserFeedback_(session, feedbackText) {
  const persona = normalizePersona_(getPersonaById_(session.persona_id));
  const mirrors = getAllRowsAsObjects_(CONFIG.SHEETS.MIRRORS).filter(m => m.session_id === session.session_id);
  const shownWords = mirrors.length ? String(mirrors[mirrors.length - 1].gentle_reflection || '') : '';
  const now = new Date();

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const ss = getSpreadsheet_();
    let fbSheet = ss.getSheetByName(CONFIG.SHEETS.FEEDBACKS);
    if (!fbSheet) {
      fbSheet = ss.insertSheet(CONFIG.SHEETS.FEEDBACKS);
      fbSheet.appendRow(['feedback_id', 'session_id', 'user_id', 'persona_name', 'shown_own_words', 'feedback_text', 'created_at']);
      fbSheet.setFrozenRows(1);
    }

    fbSheet.appendRow([
      Utilities.getUuid(),
      session.session_id,
      session.user_id,
      persona.persona_name,
      shownWords,
      feedbackText,
      now
    ]);

    updateSessionRow_(session.rowIndex, {
      current_phase: 'DONE',
      updated_at: now
    });
  } finally {
    lock.releaseLock();
  }
}

function normalizePersona_(p) {
  const easy = EASY_PERSONA_OVERRIDES[p.persona_id];
  if (!easy) return p;
  return {
    persona_id: p.persona_id,
    error_code: p.error_code,
    persona_name: easy.persona_name,
    extreme_axis: easy.extreme_axis,
    profile_prompt: easy.profile_prompt,
    escalation_hook: easy.escalation_hook
  };
}

/**
 * ============================================================
 * プロンプト設計（大切にしたいもの ＆ 明るい実体験を自然な話し言葉で聞く）
 * ============================================================
 */
function buildSystemPrompt_(phase, turn, session, persona, logs) {
  const collectedPhrases = logs
    .filter(l => l.raw_user_phrase)
    .map(l => `「${l.raw_user_phrase}」`);
  const phrasesText = collectedPhrases.length ? collectedPhrases.join(' / ') : 'まだなし';

  const base = [
    'あなたは、ちょっと抜けていて明るく話しやすい雑談AIです。',
    'この対話の目的は、AIが答えを出したり相手をまとめたりすることではなく、相手自身の口から「大切にしたいこと」や「それにまつわる明るい出来事」の言葉が自然と出てくるのを助けることです。',
    '',
    '【話し方と長さの絶対ルール】',
    '1. とにかく短く返す：必ず「25〜55文字以内（1〜2文だけ）」にする。',
    '2. やさしい話し言葉だけ：中学生が友達とLINEするくらい簡単な言葉を使う。ひらがなを多めにする。',
    '3. 面接官っぽい熟語は禁止：「価値観」「実体験」「エピソード」「統率」「効率」「最適」「将来像」「選択」「人間関係」「解決」などの硬い言葉はセリフに絶対使わない。',
    '4. 柔らかいタメ口で話す：「そっか」「えっ違った？」「いいね〜！」「へえ〜」のように明るくリラックスして話す。',
    '5. AIが「つまり〇〇が大事なんだね」と勝手にまとめたり結論づけたりしないこと。聞くことは1回1個だけ。',
    '6. JSONの文字列の中で半角ダブルクォート(")は使わず「」を使う。末尾カンマ禁止。'
  ].join('\n');

  if (phase === 'PHASE_1_GLITCH') {
    const escalation = (session.last_correction_type === 'playing_along')
      ? `\n- 相手がノリに合わせてきたので、これだけ軽く聞いて：「${persona.escalation_hook}」`
      : '';

    return `${base}\n` +
      `【いまの勘違いデータ】${persona.persona_name}（${persona.profile_prompt}）\n\n` +
      `【いまの役割（ターン${turn}：シンプルに1個だけ勘違いする）】\n` +
      `- 短い相槌のあと、「${persona.extreme_axis}」の方向に大きく外れた決めつけを1個だけ「じゃあ〇〇ってこと？」と軽く聞く。\n` +
      `- ⭕良い例：\n` +
      `  ・「そっか、迷うよね。じゃあ『1万人のボスになれるか』が心配ってこと？」\n` +
      `  ・「あー疲れるよね。もうスマホ捨てて、山奥で10年ひとりで暮らしたい？」\n` +
      `- raw_user_phrase には、相手の発言から本人の感覚が出ている部分を「1文字も変えずにそのまま」抜き出す。${escalation}`;
  }

  // PHASE_2_EXPLORE（ターン数に応じて「大切にしたい感覚 → 明るい実体験 → その体験で好きだった所」を聞く）
  let stepGuide = '';
  if (turn === 3) {
    stepGuide = [
      '- 最初に「あ、ごめん全然ちがったね！」と明るく勘違いから降りる。',
      '- 嫌なことや暗い愚痴を深掘りせず、「じゃあ本当はどんな空気・どんな感じだと一番うれしい（ほっとする）？」のように【大切にしたい感覚】へ明るく目を向ける質問を1つだけする。',
      '- ⭕良い例：「あ、ごめん全然ちがったね！じゃあ本当は、どんな空気で過ごせると一番ほっとする？」'
    ].join('\n');
  } else if (turn === 4 || turn === 5) {
    stepGuide = [
      '- もう謝らなくてOK。相手の言葉をあたたかく受け止める短い相槌から始める。',
      '- 相手が大事にしていそうな感覚につながる【これまでの明るい実体験（楽しかった場面・夢中になれた時・ちょっと嬉しかった出来事）】を思い出しやすい簡単な質問で1つだけ聞く。',
      '- ❌ダメな例：「どんな時がしんどい？」「価値観に関わる実体験を教えて」（暗い・言葉が硬い）',
      '- ⭕良い例：',
      '  ・「いいね〜！最近でも昔でもいいんだけど、まさにそれで『あ、今楽しいかも』って思えた場面ある？」',
      '  ・「わかるな〜。これまでに時間を忘れるくらい夢中になれたのって、どんな時だった？」'
    ].join('\n');
  } else {
    stepGuide = [
      '- 出てきた出来事や言葉に「めっちゃいいね！」「素敵だね〜」と明るく共感する。',
      '- その出来事の中で【特にどんなところが嬉しかったか・これからも大事にしたいか】が本人の言葉で出るような軽い質問を1つだけする（まだ別の明るい体験を聞いてもOK）。',
      '- ⭕良い例：',
      '  ・「めっちゃいい時間だね！その時のどんなところが一番ワクワクした？」',
      '  ・「最高だね〜。そういう瞬間って、これからも大事にしていきたい感じ？」'
    ].join('\n');
  }

  return `${base}\n\n` +
    `【いまの役割（ターン${turn}：大切にしたいこと＆明るい体験をやさしい言葉で引き出す）】\n` +
    `- これまでに相手から出た言葉：${phrasesText}\n` +
    `${stepGuide}\n` +
    `- raw_user_phrase には、相手の発言から大切にしたいことや体験が出ている部分を「1文字も変えずにそのまま」抜き出す。`;
}

function buildGeminiContents_(logs, latestUserMessage) {
  const contents = [];
  const recentLogs = logs.slice(-5);
  recentLogs.forEach(log => {
    contents.push({ role: 'user', parts: [{ text: String(log.user_message) }] });
    contents.push({ role: 'model', parts: [{ text: String(log.ai_reply) }] });
  });
  contents.push({ role: 'user', parts: [{ text: String(latestUserMessage) }] });
  return contents;
}

/**
 * ============================================================
 * LINE メッセージ ＆ Flex Message 構築
 * ============================================================
 */
function buildOpeningMessage_(text) {
  return {
    type: 'text',
    text: text,
    quickReply: {
      items: OPENING_CHOICES.map(label => ({
        type: 'action',
        action: { type: 'message', label: label, text: label }
      }))
    }
  };
}

function buildTurnLineMessages_(result) {
  if (result.turn === 1 && !result.isAutoCeiling) {
    return [
      buildWarningFlex_(result.persona),
      { type: 'text', text: nonEmpty_(result.reply, 'あれ、データあってるかな…？') }
    ];
  }

  if (result.isAutoCeiling && result.wordPairs) {
    return [
      buildOwnWordsCardFlex_(result.wordPairs),
      buildFeedbackPromptMessage_()
    ];
  }

  const mirrorQuickReply = {
    items: [
      {
        type: 'action',
        action: {
          type: 'message',
          label: '🪞 ここまでの「自分の言葉」を見る',
          text: '🪞 ここまでの「自分の言葉」を見る'
        }
      }
    ]
  };

  if (result.turn === CONFIG.CHECKPOINT_TURN) {
    return [
      { type: 'text', text: nonEmpty_(result.reply, 'なるほどね〜') },
      {
        type: 'text',
        text: '💡 だいぶいい言葉が出てきたね！ここまでの言葉、いったん見てみる？（まだこのまま話し続けてもOKだよ）',
        quickReply: mirrorQuickReply
      }
    ];
  }

  const header = result.turn === 2 ? `[⚠️ まだバグり中]\n` : '';
  const msgObj = {
    type: 'text',
    text: `${header}${nonEmpty_(result.reply, 'なるほどね〜')}`
  };

  if (result.turn > CONFIG.CHECKPOINT_TURN) {
    msgObj.quickReply = mirrorQuickReply;
  }

  return [msgObj];
}

function buildFeedbackPromptMessage_() {
  return {
    type: 'text',
    text: 'ここまで話してくれてありがとう！✨\nいま試作中なので、よかったらこのまま一言だけ「使ってみた感想（気づいたこと・変だった所なんでも！）」を打ち込んで送ってもらえるとすごく嬉しいです🙏'
  };
}

function buildFeedbackThanksMessage_() {
  return {
    type: 'text',
    text: '感想ありがとうー！！めちゃくちゃ励みになります🙌\nまた気が向いたときは、下のボタンか「スタート」からいつでもどうぞ！',
    quickReply: {
      items: [
        {
          type: 'action',
          action: {
            type: 'message',
            label: 'べつの話題ではじめる',
            text: 'もう一回'
          }
        }
      ]
    }
  };
}

function buildWarningFlex_(persona) {
  return {
    type: 'flex',
    altText: `[バグ発生] まちがえて「${persona.persona_name}」のデータを読み込みました`,
    contents: {
      type: 'bubble',
      size: 'kilo',
      header: {
        type: 'box',
        layout: 'vertical',
        backgroundColor: '#7F1D1D',
        paddingAll: '12px',
        contents: [
          { type: 'text', text: '⚠️ SYSTEM BUG', color: '#FCA5A5', weight: 'bold', size: 'xs' },
          { type: 'text', text: 'データの読み込みに失敗！', color: '#FFFFFF', weight: 'bold', size: 'sm', margin: 'xs' }
        ]
      },
      body: {
        type: 'box',
        layout: 'vertical',
        backgroundColor: '#18181B',
        paddingAll: '14px',
        contents: [
          { type: 'text', text: 'まちがえて別の人のデータをセットしちゃいました。', color: '#D4D4D8', size: 'xs', wrap: true },
          {
            type: 'box',
            layout: 'vertical',
            backgroundColor: '#27272A',
            cornerRadius: 'md',
            paddingAll: '10px',
            margin: 'md',
            contents: [
              { type: 'text', text: 'いまの勘違いデータ', color: '#A1A1AA', size: 'xxs' },
              { type: 'text', text: nonEmpty_(persona.persona_name, '謎の人物'), color: '#F87171', weight: 'bold', size: 'md', margin: 'xs', wrap: true }
            ]
          }
        ]
      }
    }
  };
}

function buildOwnWordsCardFlex_(wordPairs) {
  const pairBoxes = wordPairs.map(pair => ({
    type: 'box',
    layout: 'vertical',
    backgroundColor: '#F8FAFC',
    cornerRadius: 'md',
    paddingAll: '12px',
    margin: 'md',
    contents: [
      {
        type: 'text',
        text: '💭 ' + nonEmpty_(pair.question, '会話の中で'),
        color: '#64748B',
        size: 'xxs',
        wrap: true
      },
      {
        type: 'text',
        text: `「${nonEmpty_(pair.quote, '...')}」`,
        color: '#0F172A',
        weight: 'bold',
        size: 'sm',
        wrap: true,
        margin: 'xs'
      }
    ]
  }));

  return {
    type: 'flex',
    altText: 'ここまでで自然と出てきた「あなたの言葉」',
    contents: {
      type: 'bubble',
      header: {
        type: 'box',
        layout: 'vertical',
        backgroundColor: '#0F766E',
        paddingAll: '16px',
        contents: [
          { type: 'text', text: '🪞 AIはまとめません。そのまま映すだけ', color: '#99F6E4', size: 'xxs', weight: 'bold' },
          { type: 'text', text: '自然と出てきた「あなたの言葉」', color: '#FFFFFF', size: 'md', weight: 'bold', margin: 'xs', wrap: true }
        ]
      },
      body: {
        type: 'box',
        layout: 'vertical',
        paddingAll: '16px',
        contents: [
          ...pairBoxes,
          { type: 'separator', margin: 'lg' },
          {
            type: 'box',
            layout: 'vertical',
            backgroundColor: '#F0FDFA',
            cornerRadius: 'md',
            paddingAll: '12px',
            margin: 'lg',
            contents: [
              {
                type: 'text',
                text: '🌱 自分で見つけるきっかけに',
                color: '#0F766E',
                size: 'xs',
                weight: 'bold'
              },
              {
                type: 'text',
                text: '自分の言葉を眺めてみて、「何を大切にしていそうか」、そこから「どうしたいか」、何か浮かぶものはありますか？',
                color: '#134E4A',
                size: 'xs',
                wrap: true,
                margin: 'sm'
              }
            ]
          }
        ]
      },
      footer: {
        type: 'box',
        layout: 'vertical',
        spacing: 'sm',
        paddingAll: '12px',
        contents: [
          {
            type: 'button',
            style: 'primary',
            color: '#0F766E',
            height: 'sm',
            action: { type: 'message', label: '💬 このまま会話を続ける', text: 'このまま会話を続ける' }
          },
          {
            type: 'button',
            style: 'secondary',
            height: 'sm',
            action: { type: 'message', label: '✉️ ここで終えて感想を送る', text: 'ここで終えて感想を送る' }
          },
          {
            type: 'button',
            style: 'link',
            height: 'sm',
            action: { type: 'message', label: '🔄 べつの話題ではじめる', text: 'もう一回' }
          }
        ]
      }
    }
  };
}

function nonEmpty_(val, fallback) {
  const s = String(val || '').trim();
  return s.length > 0 ? s : fallback;
}

/**
 * ============================================================
 * API使いすぎ防止ブレーカー ＆ LINE / Gemini API通信
 * ============================================================
 */
function checkAndIncrementDailyQuota_() {
  // 同時実行で件数の読み書きが重ならないよう、ロックの中で更新する
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const props = PropertiesService.getScriptProperties();
    const today = Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy-MM-dd');
    const savedDate = props.getProperty('USAGE_DATE');
    let count = (savedDate === today) ? Number(props.getProperty('USAGE_COUNT') || 0) : 0;

    if (count >= CONFIG.DAILY_API_CALL_LIMIT) {
      throw new Error('🌙 今日の利用枠（先着上限）がいっぱいになりました！また明日あそびに来てね🙏');
    }

    props.setProperties({
      USAGE_DATE: today,
      USAGE_COUNT: String(count + 1)
    });
  } finally {
    lock.releaseLock();
  }
}

function replyLineMessage_(replyToken, messages) {
  const token = PropertiesService.getScriptProperties().getProperty('LINE_CHANNEL_ACCESS_TOKEN');
  if (!token) throw new Error('⚠️ LINE_CHANNEL_ACCESS_TOKEN が未設定です。');

  const res = UrlFetchApp.fetch('https://api.line.me/v2/bot/message/reply', {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + token },
    payload: JSON.stringify({ replyToken: replyToken, messages: messages }),
    muteHttpExceptions: true
  });

  if (res.getResponseCode() !== 200) {
    console.error('LINE Reply Error: ' + res.getContentText());
  }
}

function showLoadingAnimation_(userId) {
  const token = PropertiesService.getScriptProperties().getProperty('LINE_CHANNEL_ACCESS_TOKEN');
  if (!token) return;
  try {
    UrlFetchApp.fetch('https://api.line.me/v2/bot/chat/loading/start', {
      method: 'post',
      contentType: 'application/json',
      headers: { Authorization: 'Bearer ' + token },
      payload: JSON.stringify({ chatId: userId, loadingSeconds: 15 }),
      muteHttpExceptions: true
    });
  } catch (_) {}
}

function parseJsonRobust_(rawText) {
  let s = String(rawText || '').trim();
  const fenceMatch = s.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fenceMatch) s = fenceMatch[1].trim();

  const firstBrace = s.indexOf('{');
  const lastBrace = s.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    s = s.slice(firstBrace, lastBrace + 1);
  }

  try {
    return JSON.parse(s);
  } catch (_) {}

  const repaired = s.replace(/,(\s*[}\]])/g, '$1');
  return JSON.parse(repaired);
}

function callGeminiJson_(systemPrompt, contents, responseSchema) {
  const apiKey = PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY');
  if (!apiKey) throw new Error('⚠️ GEMINI_API_KEY を登録してください。');

  checkAndIncrementDailyQuota_();

  const models = CONFIG.CHAT_MODELS;
  let lastError = '';

  for (let i = 0; i < models.length; i++) {
    const model = models[i];
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
    const generationConfig = {
      responseMimeType: 'application/json',
      responseSchema: responseSchema
    };
    if (model.indexOf('gemini-4') === 0) {
      generationConfig.thinkingConfig = { thinkingLevel: 'low' };
    }

    const res = UrlFetchApp.fetch(url, {
      method: 'post',
      contentType: 'application/json',
      headers: { 'x-goog-api-key': apiKey },
      payload: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: contents,
        generationConfig: generationConfig
      }),
      muteHttpExceptions: true
    });

    const code = res.getResponseCode();
    if (code === 200) {
      try {
        const json = JSON.parse(res.getContentText());
        const parts = (json.candidates && json.candidates[0] && json.candidates[0].content && json.candidates[0].content.parts) || [];
        const textPart = parts.find(p => !p.thought && p.text) || parts[0];
        const rawText = textPart && textPart.text;
        if (!rawText) throw new Error('AIから空の応答が返りました。');
        return parseJsonRobust_(rawText);
      } catch (parseErr) {
        lastError = `JSON解析リトライ(${model}): ${parseErr.message}`;
        console.warn(lastError);
        if (i < models.length - 1) continue;
        throw new Error('⚠️ 読み取りエラーが起きました。もう一度だけ送ってみて🙏');
      }
    }

    lastError = `モデル ${model} エラー(${code}): ${res.getContentText()}`;
    console.warn(lastError);

    if ([404, 429, 500, 502, 503, 504].indexOf(code) !== -1 && i < models.length - 1) {
      Utilities.sleep(800);
      continue;
    }
    throw new Error(lastError);
  }

  throw new Error(lastError);
}

/**
 * ============================================================
 * スプレッドシート読み書き ＆ 初期構築（setupSheets）
 * ============================================================
 */
function getSpreadsheet_() {
  const id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  const ss = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('スプレッドシートの「拡張機能 → Apps Script」から作成してください。');
  return ss;
}

function getSheet_(name) {
  const sheet = getSpreadsheet_().getSheetByName(name);
  if (!sheet) throw new Error(`シート「${name}」がありません。setupSheets を1回実行してください。`);
  return sheet;
}

function getAllRowsAsObjects_(sheetName) {
  const values = getSheet_(sheetName).getDataRange().getValues();
  if (values.length < 2) return [];
  const headers = values[0];
  return values.slice(1).map((row, idx) => {
    const obj = { rowIndex: idx + 2 };
    headers.forEach((h, i) => { obj[h] = row[i]; });
    return obj;
  });
}

function pickRandomPersona_(userId) {
  const active = getAllRowsAsObjects_(CONFIG.SHEETS.PERSONAS).filter(p => p.is_active === true || p.is_active === 'TRUE');
  if (!active.length) throw new Error('Personasシートに有効なキャラがありません。');
  const userSessions = getAllRowsAsObjects_(CONFIG.SHEETS.SESSIONS).filter(s => s.user_id === userId);
  const lastPersonaId = userSessions.length ? userSessions[userSessions.length - 1].persona_id : null;
  const candidates = active.length > 1 ? active.filter(p => p.persona_id !== lastPersonaId) : active;
  return candidates[Math.floor(Math.random() * candidates.length)];
}

function getPersonaById_(personaId) {
  const found = getAllRowsAsObjects_(CONFIG.SHEETS.PERSONAS).find(p => p.persona_id === personaId);
  if (!found) throw new Error('ペルソナが見つかりません: ' + personaId);
  return found;
}

function getSessionById_(sessionId) {
  return getAllRowsAsObjects_(CONFIG.SHEETS.SESSIONS).find(s => s.session_id === sessionId);
}

function getActiveSession_(userId) {
  const sessions = getAllRowsAsObjects_(CONFIG.SHEETS.SESSIONS).filter(s => s.user_id === userId && s.current_phase !== 'DONE');
  return sessions.length ? sessions[sessions.length - 1] : null;
}

function getLogsBySessionId_(sessionId) {
  return getAllRowsAsObjects_(CONFIG.SHEETS.LOGS)
    .filter(l => l.session_id === sessionId)
    .sort((a, b) => Number(a.turn) - Number(b.turn));
}

function updateSessionRow_(rowIndex, updates) {
  const sheet = getSheet_(CONFIG.SHEETS.SESSIONS);
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const rowRange = sheet.getRange(rowIndex, 1, 1, headers.length);
  const rowValues = rowRange.getValues()[0];
  headers.forEach((h, i) => {
    if (updates[h] !== undefined) rowValues[i] = updates[h];
  });
  rowRange.setValues([rowValues]);
}

function setupSheets() {
  const ss = getSpreadsheet_();
  const definitions = {
    [CONFIG.SHEETS.PERSONAS]: {
      headers: ['persona_id', 'persona_name', 'error_code', 'extreme_axis', 'profile_prompt', 'escalation_hook', 'is_active'],
      rows: [
        ['P01', '世界を牛耳るボス', 'ERR-901-BOSS', 'みんなの上に立って勝ちたい', '相手を「1万人の子分をひきいて、世界のトップに立ちたいボス」だと勘違いしている。', 'じゃあ毎朝5時に起きて、300人にダメ出しする毎日でもいいんだ？', true],
        ['P02', '毎晩パーティーの大金持ち', 'ERR-402-PARTY', 'お金とノリと派手な人づきあい', '相手を「毎晩50人とパーティーしながら、100億円かせぎたいパリピ社長」だと勘違いしている。', 'じゃあ毎日知らない人50人とハイタッチして、貯金ゼロで勝負したいんだ？', true],
        ['P03', '山奥でひとり暮らしの仙人', 'ERR-703-HERMIT', 'だれとも関わらず一人で生きる', '相手を「スマホも友達もぜんぶ捨てて、山奥でずっと一人で暮らしたい仙人」だと勘違いしている。', 'じゃあこれから10年だれとも一言もしゃべらない生活がいちばん幸せ？', true],
        ['P04', '感情ゼロのお仕事ロボット', 'ERR-500-ROBOT', 'ムダなし・休みなし・感情なし', '相手を「おしゃべりや寄り道が大嫌いで、毎日ロボットみたいに働きたい人」だと勘違いしている。', 'じゃあ趣味も休憩もぜんぶやめて、毎日16時間おなじ作業だけしたいってこと？', true],
        ['P05', '全国民のアイドルスター', 'ERR-302-STAR', 'いつでもみんなに注目されたい', '相手を「テレビやSNSで毎日1万人にキャーキャー言われたいスーパースター」だと勘違いしている。', 'じゃあ24時間カメラで撮られて、休みゼロで目立ち続けたいんだ？', true]
      ]
    },
    [CONFIG.SHEETS.SESSIONS]: {
      headers: ['session_id', 'user_id', 'persona_id', 'current_turn', 'correction_count', 'current_phase', 'last_correction_type', 'created_at', 'updated_at'],
      rows: []
    },
    [CONFIG.SHEETS.LOGS]: {
      headers: ['log_id', 'session_id', 'turn', 'phase', 'user_message', 'ai_reply', 'is_correction', 'correction_type', 'raw_user_phrase', 'phrase_temperature', 'sync_rate', 'timestamp'],
      rows: []
    },
    [CONFIG.SHEETS.MIRRORS]: {
      headers: ['mirror_id', 'session_id', 'user_id', 'assigned_persona', 'own_words_json', 'gentle_reflection', 'closing_question', 'created_at'],
      rows: []
    },
    [CONFIG.SHEETS.FEEDBACKS]: {
      headers: ['feedback_id', 'session_id', 'user_id', 'persona_name', 'shown_own_words', 'feedback_text', 'created_at'],
      rows: []
    },
    [CONFIG.SHEETS.CONSENTS]: {
      headers: ['user_id', 'consent_version', 'consented_at'],
      rows: []
    }
  };

  Object.keys(definitions).forEach(name => {
    let sheet = ss.getSheetByName(name);
    if (!sheet) sheet = ss.insertSheet(name);
    if (sheet.getLastRow() === 0) {
      sheet.appendRow(definitions[name].headers);
      definitions[name].rows.forEach(r => sheet.appendRow(r));
      sheet.setFrozenRows(1);
    }
  });
  Logger.log('全シートの自動構築が完了しました！');
}
