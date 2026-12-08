import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BOT_SETUP_COMMANDS,
  DEFAULT_BOT_MAX_CHARS,
  YOUTUBE_BOT_MAX_CHARS,
  buildBotMacro,
  maskBotTokenInText,
  sanitizeBotTextReply,
} from '../lib/botTextHelpers.ts';

test('sanitizeBotTextReply enforces strict 195-char cap on YouTube and 350-char cap elsewhere', () => {
  const longText = 'A'.repeat(420);

  const yt = sanitizeBotTextReply(longText, 'youtube');
  assert.equal(yt.length, YOUTUBE_BOT_MAX_CHARS);
  assert.ok(yt.endsWith('…'));

  const twitch = sanitizeBotTextReply(longText, 'twitch');
  assert.equal(twitch.length, DEFAULT_BOT_MAX_CHARS);
  assert.ok(twitch.endsWith('…'));

  const kick = sanitizeBotTextReply(longText, 'kick');
  assert.equal(kick.length, DEFAULT_BOT_MAX_CHARS);
});

test('sanitizeBotTextReply strips newlines, control chars, and leading / or . command injections', () => {
  const injected = '  /. /ban @everyone\n\r\tSecond line\x07 here  ';
  const cleaned = sanitizeBotTextReply(injected, 'youtube');
  assert.equal(cleaned, 'ban @everyone Second line here');
  assert.ok(!cleaned.includes('\n'));
  assert.ok(!cleaned.includes('\r'));
  assert.ok(!cleaned.startsWith('/'));
  assert.ok(!cleaned.startsWith('.'));

  const dotCommand = '...timeout user 600';
  assert.equal(sanitizeBotTextReply(dotCommand, 'twitch'), 'timeout user 600');
});

test('maskBotTokenInText redacts raw token across all bot macro formats', () => {
  const secretToken = 'super_secret_overlay_tok_987654321';
  const rankSpec = BOT_SETUP_COMMANDS.find((c) => c.cmd === '!rank')!;
  const joinSpec = BOT_SETUP_COMMANDS.find((c) => c.cmd === '!join')!;

  for (const service of ['nightbot', 'streamelements', 'botrix', 'raw'] as const) {
    const macro = buildBotMacro({
      service,
      origin: 'https://copstracker.example',
      streamerId: 42,
      token: secretToken,
      spec: service === 'nightbot' ? rankSpec : joinSpec,
      platform: 'youtube',
    });

    assert.ok(macro.includes(secretToken), `${service} raw macro should include live token`);
    const masked = maskBotTokenInText(macro);
    assert.ok(!masked.includes(secretToken), `${service} masked macro must never leak raw token`);
    assert.ok(masked.includes('token=••••••'), `${service} masked macro must show token=••••••`);
  }
});

test('buildBotMacro includes proper query/user placeholders per service', () => {
  const rankSpec = BOT_SETUP_COMMANDS.find((c) => c.cmd === '!rank')!;
  const joinSpec = BOT_SETUP_COMMANDS.find((c) => c.cmd === '!join')!;

  const nbRank = buildBotMacro({
    service: 'nightbot',
    origin: 'https://site.test',
    streamerId: 7,
    token: 'tok123',
    spec: rankSpec,
    platform: 'youtube',
  });
  assert.equal(
    nbRank,
    '$(urlfetch https://site.test/api/bot/text?streamer=7&token=tok123&cmd=rank&platform=youtube&q=$(querystring))'
  );

  const brJoin = buildBotMacro({
    service: 'botrix',
    origin: 'https://site.test',
    streamerId: 7,
    token: 'tok123',
    spec: joinSpec,
    platform: 'kick',
  });
  assert.equal(
    brJoin,
    '$(fetch https://site.test/api/bot/text?streamer=7&token=tok123&cmd=join&platform=kick&user=$(sender))'
  );
});
