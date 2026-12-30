# Run from server/ with Python Playwright and Chrome installed.
import os
import subprocess
from playwright.sync_api import sync_playwright, expect

fixture = subprocess.Popen(['node', 'test/ui-fixture.mjs'], env={**os.environ, 'E2E': '1'},
                           stdin=subprocess.PIPE, stdout=subprocess.PIPE, encoding='utf-8', errors='replace')
try:
    for line in fixture.stdout:
        if 'fixture ready' in line:
            break
    else:
        raise RuntimeError('Fixture failed to start')
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', headless=True)
        page = browser.new_page()
        # Deterministic browser events, no device access or remote speech service.
        page.add_init_script("""
            window.SpeechRecognition = class {
              start() { window.mic = this; this.onstart(); }
              stop() { this.stops = (this.stops || 0) + 1; }
              abort() { this.aborted = true; }
              emit(...parts) {
                this.onresult({results: parts.map(text => [{transcript: text}])});
              }
            };
            window.SpeechSynthesisUtterance = class {
              constructor(text) { this.text = text; }
            };
            Object.defineProperty(window, 'speechSynthesis', {value: {
              getVoices: () => [], cancel: () => { window.cancelled = true; },
              speak: line => { window.line = line; window.cancelled = false; }
            }});
        """)
        page.on('pageerror', lambda error: print(ascii(str(error)), flush=True))
        page.on('requestfailed', lambda r: print(r.url.split('?')[0], r.failure, flush=True))
        page.set_default_timeout(15000)
        token = page.request.get('http://127.0.0.1:5051/fixture-token').json()['token']
        page.goto('http://localhost:5174/')
        page.get_by_text('Try a sample').click()
        page.get_by_role('button', name='Scientist', exact=True).click()
        expect(page.get_by_text('Debate the Scientist')).to_be_visible()
        page.keyboard.press('Escape')
        page.goto('http://localhost:5174/dashboard')
        page.get_by_text('Cities should make public transport free').click()
        page.get_by_text('Argue against', exact=True).click()
        expect(page.locator('#topic')).to_have_value('Cities should make public transport free')
        expect(page.locator('input[name=stance][value=against]')).to_be_checked()
        page.evaluate("token => localStorage.setItem('debate_jwt', token)", token)
        page.goto('http://localhost:5174/personas')
        page.get_by_text('Create persona', exact=True).click()
        page.get_by_label('Persona name').fill('City analyst')
        page.get_by_label('Area of expertise').fill('Public transport')
        page.get_by_role('combobox', name='Tone', exact=True).select_option('Direct')
        page.get_by_text('Save persona').click()
        page.get_by_text('City analyst', exact=False).first.click()
        expect(page.locator('.persona-card.is-selected')).to_contain_text('City analyst')
        page.locator('#document option').nth(1).wait_for(state='attached')
        page.locator('#document').select_option(index=1)
        page.locator('#document').select_option(index=2)
        expect(page.locator('.sources-picker .chip')).to_have_count(2)
        page.get_by_label('Debate mode').select_option('formal')
        page.get_by_label('Difficulty').select_option('expert')
        page.get_by_label('Practice time per turn').select_option('60')
        page.get_by_text('Start 60s timer').click()
        page.get_by_text('Reset timer').click()
        page.locator('#topic').fill('Private research')
        page.locator('#argument').fill('Private research supports this proposition.')
        page.get_by_text('Enter the debate').click()
        page.locator('.error-notice, .argument-card.ai').first.wait_for(timeout=30000)
        expect(page.locator('.argument-card.ai')).to_contain_text('Fixture counterargument', timeout=15000)
        expect(page.locator('.argument-card.ai .evidence-details summary')).to_contain_text('2 retrieved')
        expect(page.locator('.reply-body strong')).to_have_text('counterargument')
        page.get_by_role('button', name='Listen', exact=True).click()
        assert page.evaluate('line.text') == 'Fixture counterargument.'
        page.evaluate('window.oldLine = line')
        page.get_by_role('button', name='Listen', exact=True).click()
        page.evaluate('oldLine.onend()')
        expect(page.get_by_text('Stop audio')).to_be_visible()
        draft = page.locator('#reply')
        draft.fill('My view:')
        mic = page.get_by_label('Dictate argument')
        mic.click()
        assert page.evaluate('cancelled && mic.continuous')
        page.evaluate("mic.emit('First point.', 'Sec')")
        page.get_by_label('Stop microphone').click()
        expect(page.get_by_text('Send argument')).to_be_disabled()
        page.evaluate("mic.emit('First point.', 'Second point.'); mic.onend()")
        expect(draft).to_have_value('My view: First point. Second point.')
        mic.click()
        page.evaluate("mic.onerror({error: 'not-allowed'})")
        expect(page.get_by_text('Microphone permission denied.', exact=False)).to_be_visible()
        expect(draft).to_have_value('My view: First point. Second point.')
        page.get_by_label('Voice turn timer').select_option('30')
        mic.click()
        page.evaluate("""mic.emit('Timed answer.');
            const now = performance.now.bind(performance);
            performance.now = () => now() + 31000;""")
        page.wait_for_function('mic.stops === 1')
        page.evaluate('delete performance.now; mic.onend()')
        expect(draft).to_have_value('My view: First point. Second point. Timed answer.')
        mic.click()
        page.evaluate("mic.emit('x'.repeat(2100)); mic.onend()")
        expect(page.get_by_text('Send argument')).to_be_disabled()
        assert len(draft.input_value()) > 2100
        draft.fill('')
        page.get_by_role('button', name='Voice debate', exact=True).click()
        room = page.get_by_role('dialog')
        page.set_viewport_size({'width': 375, 'height': 812})
        expect(room).to_be_visible()
        assert room.evaluate('el => el.scrollWidth <= el.clientWidth && el.offsetWidth <= innerWidth')
        room.get_by_label('Language').select_option('hindi')
        room.get_by_label('Speed').select_option('1.2')
        room.get_by_text('Replay', exact=True).click()
        assert page.evaluate("line.lang === 'hi-IN' && line.rate === 1.2")
        room.get_by_text('Interrupt and speak').click()
        assert page.evaluate("cancelled && mic.lang === 'hi-IN'")
        page.evaluate("mic.emit('Unfinished'); mic.onend()")
        expect(room.get_by_label('Your draft')).to_have_value('Unfinished')
        room.get_by_label('Your draft').fill('')
        room.get_by_label('Language').select_option('hinglish')
        room.get_by_text('Start hands-free').click()
        page.evaluate("mic.emit('A private test passage');")
        expect(room.locator('.voice-caption')).to_contain_text('A private test passage')
        page.evaluate('''window.firstMic = mic;
            const result = [{transcript: "A private test passage supports my position."}];
            result.isFinal = true;
            mic.onresult({results:[result]});''')
        page.wait_for_function('mic.stops === 1')
        with page.expect_request('**/messages') as sent:
            page.evaluate('mic.onend()')
        assert sent.value.post_data_json['language'] == 'hinglish'
        room.get_by_text('Interrupt and speak').wait_for()
        assert page.evaluate("line.lang === 'en-IN' && firstMic === mic")
        page.evaluate('line.onend()')
        page.wait_for_function('firstMic !== mic')
        page.evaluate("mic.emit('Keep my draft')")
        room.get_by_text('Pause', exact=True).click()
        assert page.evaluate('mic.aborted')
        room.get_by_label('Close dialog').click()
        expect(draft).to_have_value('Keep my draft')
        page.set_viewport_size({'width': 1280, 'height': 800})
        expect(page.locator('.conversation > .argument-card')).to_have_count(4)
        failed_keys = []
        def fail_once(route):
            failed_keys.append(route.request.headers['idempotency-key'])
            route.fulfill(status=502, json={'error': 'AI model unavailable. Please try again in a moment.'})
        page.route('**/messages', fail_once, times=1)
        page.get_by_text('Regenerate last reply').click()
        with page.expect_request('**/messages') as retried:
            page.get_by_text('Try again', exact=True).click()
        assert retried.value.headers['idempotency-key'] == failed_keys[0]
        expect(page.get_by_text('Regenerate last reply')).to_be_enabled()
        page.reload()
        expect(page.locator('.conversation > .argument-card')).to_have_count(4)
        expect(page.locator('.practice-info')).to_contain_text('Round 3 of 3')
        expect(page.locator('.practice-info')).to_contain_text('expert')
        page.goto('http://localhost:5174/settings')
        page.get_by_text('Connected with Google').wait_for()
        page.get_by_role('button', name='preferences', exact=True).click()
        page.get_by_label('Appearance').select_option('dark')
        page.get_by_label('Reduce motion').check()
        page.get_by_text('Preferences saved to your account.').wait_for()
        page.reload()
        expect(page.get_by_label('Reduce motion')).to_be_checked()
        expect(page.locator('html')).to_have_attribute('data-theme', 'dark')
        page.goto('http://localhost:5174/settings')
        with page.expect_download() as download:
            page.get_by_text('Download my data').click()
        assert download.value.suggested_filename == 'debategpt-export.json'
        page.goto('http://localhost:5174/analytics')
        expect(page.get_by_text('Your debate activity')).to_be_visible()
        expect(page.locator('.activity-row')).to_have_count(2)
        page.set_viewport_size({'width': 375, 'height': 812})
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        page.locator('.activity-link').first.click()
        expect(page.locator('.conversation > .argument-card')).to_have_count(4)
        page.locator('#reply').fill('My closing argument is about the evidence.')
        page.get_by_text('Send argument').click()
        expect(page.get_by_text('View summary')).to_be_visible()
        page.reload()
        expect(page.locator('.practice-info')).to_contain_text('3 of 3 rounds played')
        expect(page.locator('#reply')).to_have_count(0)
        def check_width():
            width = page.evaluate('document.documentElement.scrollWidth')
            assert width <= 375, (page.url, width)

        check_width()
        page.get_by_text('View summary').click()
        page.get_by_text('Generate coaching report').click()
        expect(page.locator('.coach-score')).to_have_text('60/100', timeout=15000)
        check_width()
        page.reload()
        expect(page.locator('.coach-score')).to_have_text('60/100')
        with page.expect_download() as report:
            page.get_by_text('Download report').click()
        assert report.value.suggested_filename == 'debategpt-coaching.txt'
        page.get_by_text('Track progress').click()
        expect(page.get_by_text('Coaching progress')).to_be_visible()
        page.goto('http://localhost:5174/history')
        page.get_by_label('Sort debates').select_option('topic')
        page.get_by_placeholder('Search topics', exact=False).fill('Climate')
        expect(page.locator('.debate-card')).to_have_count(1)
        page.get_by_text('Clear filters').click()
        expect(page.locator('.debate-card')).to_have_count(2)
        check_width()
        page.goto('http://localhost:5174/library')
        page.get_by_label('Filter by document status').select_option('ready')
        page.get_by_text('Private research test', exact=True).click()
        page.get_by_placeholder('Find text in these passages').fill('unrelated')
        expect(page.get_by_text('No matching passages.')).to_be_visible()
        page.keyboard.press('Escape')
        check_width()
        for path, selector in [('research', '#research-topic'), ('settings?tab=preferences', '.preference-row'),
                               ('setup', '#topic'), ('dashboard', '.dashboard-grid'), ('', '.landing-hero')]:
            page.goto('http://localhost:5174/' + path)
            page.locator(selector).first.wait_for()
            check_width()
        browser.close()
        print('Browser checks passed')
finally:
    if fixture.poll() is None:
        fixture.communicate('stop\n', timeout=30)
