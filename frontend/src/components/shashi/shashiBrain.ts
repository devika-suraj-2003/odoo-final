import type { Emotion } from './ShashiFace'

/**
 * Ramu's offline answers: keyword intents in English, Hindi and Hinglish.
 * Used when the backend has no AI key or there is no internet, so the demo always works.
 */

export type Reply = { text: string; emotion: Emotion; go?: string }
type Who = 'guest' | 'farmer' | 'staff' | 'operator'
type Say = { en: string; hi: string }
type Intent = { id: string; words: RegExp; emotion: Emotion; say: (who: Who) => Say; go?: (who: Who) => string | undefined }

export function audience(page: string): Who {
  if (page.startsWith('/kisan')) return 'farmer'
  if (page.startsWith('/op')) return 'operator'
  if (page === '/' || page === '/login' || page.startsWith('/queue') || page.startsWith('/bill') || page.startsWith('/f/')) return 'guest'
  return 'staff'
}

const INTENTS: Intent[] = [
  {
    id: 'sad',
    words: /loss|lost|fail|ruin|destroy|sad|cry|died|dead|nuksan|nuksaan|barbad|dukh|rona|नुकसान|बर्बाद|दुख|दुःख|रो |रोना|फसल खराब|सूख|मर गय|ਨੁਕਸਾਨ/i,
    emotion: 'crying',
    say: () => ({
      en: 'Oh, that hurts my old heart too. Crops fail sometimes, but you are not alone. Talk to the Dharti office about your dues; they can give you more time.',
      hi: 'अरे, यह सुनकर मेरा भी दिल भर आया। फसल कभी कभी साथ नहीं देती, पर आप अकेले नहीं हैं। अपने बकाया के बारे में Dharti दफ़्तर से बात कीजिए, वे समय दे सकते हैं।',
    }),
  },
  {
    id: 'joke',
    words: /joke|funny|laugh|mazak|mazaak|hasao|मज़ाक|मजाक|हंसा|हँसा|चुटकुला|chutkula/i,
    emotion: 'laughing',
    say: () => ({
      en: 'Ha ha! My tractor once asked me for a holiday. I said: first finish my field, then we both rest!',
      hi: 'हा हा! एक दिन मेरा ट्रैक्टर बोला, मुझे छुट्टी चाहिए। मैंने कहा, पहले मेरा खेत जोत दे, फिर हम दोनों आराम करेंगे!',
    }),
  },
  {
    id: 'thanks',
    words: /thank|thanks|shukriya|dhanyavad|धन्यवाद|शुक्रिया|ਧੰਨਵਾਦ|bahut accha|great|nice/i,
    emotion: 'happy',
    say: () => ({
      en: 'Happy to help, beta. Ask me anything about the app, any time.',
      hi: 'खुशी हुई बेटा। ऐप के बारे में कुछ भी पूछना हो तो कभी भी पूछ लेना।',
    }),
  },
  {
    id: 'wow',
    words: /really|wow|seriously|sach me|sach mein|सच में|सचमुच|क्या बात|kya baat|वाह|vah|waah/i,
    emotion: 'surprised',
    say: () => ({
      en: 'Yes, really! The app does a lot. Ask me how booking, rain tokens or the khata work.',
      hi: 'हाँ, सच में! यह ऐप बहुत काम करता है। बुकिंग, बारिश का टोकन या खाता कैसे चलता है, पूछिए।',
    }),
  },
  {
    id: 'staffAccount',
    words: /owner|manager|mechanic|operator|staff|employee|स्टाफ|मालिक|मैनेजर|मैकेनिक|ऑपरेटर|add staff|naukar/i,
    emotion: 'neutral',
    say: (who) =>
      who === 'staff'
        ? {
            en: 'Staff accounts are fixed. Only the owner adds a manager, operator or mechanic, from Settings. Nobody can sign up as staff.',
            hi: 'स्टाफ के खाते पक्के हैं। मैनेजर, ऑपरेटर या मैकेनिक सिर्फ़ मालिक Settings से जोड़ते हैं। कोई खुद स्टाफ बनकर साइन अप नहीं कर सकता।',
          }
        : {
            en: 'Only farmers can sign up. Office staff use the Office staff link to log in, and only the owner can add staff.',
            hi: 'साइन अप सिर्फ़ किसान कर सकते हैं। दफ़्तर का स्टाफ "Office staff" लिंक से लॉग इन करता है, और स्टाफ सिर्फ़ मालिक जोड़ते हैं।',
          },
    go: (who) => (who === 'staff' ? '/settings' : undefined),
  },
  {
    id: 'signup',
    words: /sign ?up|register|new account|create account|naya khata|account bana|रजिस्टर|नया खाता|खाता बना|साइन अप|ਨਵਾਂ/i,
    emotion: 'happy',
    say: () => ({
      en: 'On the home page tap New farmer. Fill your name, phone, village, land and crop, type your password two times, and enter the 4-digit SMS code we send to check your phone. If your crop is not in the list, pick Other and write its name.',
      hi: 'होम पेज पर "नया किसान" दबाइए। नाम, फ़ोन, गाँव, ज़मीन और फसल भरिए, फिर पासवर्ड दो बार लिखिए और फ़ोन पर आया 4 अंकों का SMS कोड डालिए। अगर आपकी फसल सूची में नहीं है, तो "अन्य" चुनकर उसका नाम लिख दीजिए।',
    }),
  },
  {
    id: 'password',
    words: /password|forgot|otp|code|login|log in|पासवर्ड|भूल|कोड|लॉग इन|लॉगिन|ਪਾਸਵਰਡ/i,
    emotion: 'thinking',
    say: (who) =>
      who === 'farmer'
        ? {
            en: 'You can change your password on the password screen. The eye button shows what you typed, so you can check it.',
            hi: 'पासवर्ड वाले पेज पर आप अपना पासवर्ड बदल सकते हैं। आँख वाला बटन दबाकर देख लीजिए कि आपने क्या लिखा।',
          }
        : {
            en: 'Log in with your phone and password. Forgot it? Choose SMS code and we send a 4-digit code to your phone. The eye button shows the password you typed.',
            hi: 'फ़ोन नंबर और पासवर्ड से लॉग इन कीजिए। भूल गए? "SMS कोड" चुनिए, आपके फ़ोन पर 4 अंकों का कोड आएगा। आँख वाला बटन लिखा हुआ पासवर्ड दिखाता है।',
          },
    go: (who) => (who === 'farmer' ? '/kisan/password' : undefined),
  },
  {
    id: 'rain',
    words: /rain|soybean|soya|sowing|monsoon|barish|baarish|बारिश|सोयाबीन|बुवाई|बुआई|बोवनी|मानसून|ਮੀਂਹ/i,
    emotion: 'thinking',
    say: (who) =>
      who === 'staff'
        ? {
            en: 'Enter the rain reading on the Rain screen. When there is enough rain, the soybean sowing queue opens and farmers get an SMS in token order.',
            hi: 'बारिश वाले पेज पर बारिश दर्ज कीजिए। जब पूरी बारिश हो जाती है, सोयाबीन बुवाई की लाइन खुलती है और किसानों को टोकन के क्रम से SMS जाता है।',
          }
        : {
            en: 'Soybean sowing waits for enough rain. Book now and you get a token at once; when the rain is enough, we send you an SMS and the seed drill comes in token order.',
            hi: 'सोयाबीन की बुवाई पूरी बारिश का इंतज़ार करती है। अभी बुक करो, टोकन तुरंत मिल जाएगा; बारिश पूरी होते ही SMS आएगा और सीड ड्रिल टोकन के क्रम से आएगी।',
          },
    go: (who) => (who === 'staff' ? '/rain' : who === 'farmer' ? '/kisan/book' : undefined),
  },
  {
    id: 'breakdown',
    words: /break ?down|broke|repair|not working|puncture|mechanic|kharab|खराब|ख़राब|टूट|मरम्मत|बंद हो/i,
    emotion: 'worried',
    say: (who) =>
      who === 'operator'
        ? { en: 'Stop the machine safely, then open Report breakdown, add a photo and send. The mechanic gets it at once.', hi: 'मशीन को सुरक्षित रोकिए, फिर "खराबी बताओ" खोलिए, फ़ोटो लगाइए और भेज दीजिए। मैकेनिक को तुरंत पता चल जाएगा।' }
        : { en: 'Oh no! Breakdowns go to the Service board, where the mechanic sees them and the jobs for that machine are moved.', hi: 'अरे! खराबी "सर्विस बोर्ड" पर जाती है, जहाँ मैकेनिक देखता है और उस मशीन के काम आगे खिसका दिए जाते हैं।' },
    go: (who) => (who === 'operator' ? '/op/breakdown' : who === 'staff' ? '/mechanic' : undefined),
  },
  {
    id: 'cancel',
    words: /cancel|radd|रद्द|कैंसल|hatao|nahi chahiye|नहीं चाहिए/i,
    emotion: 'neutral',
    say: () => ({
      en: 'Open My bookings, find your token and tap Cancel booking. The machine is freed for the next farmer.',
      hi: '"मेरी बुकिंग" खोलिए, अपना टोकन ढूँढिए और "बुकिंग रद्द करें" दबाइए। मशीन अगले किसान के लिए खाली हो जाएगी।',
    }),
    go: (who) => (who === 'staff' ? '/today' : '/kisan/bookings'),
  },
  {
    id: 'price',
    words: /price|rate|cost|charge|kitna|kitne|paisa lagega|किराया|दाम|रेट|कितना|कितने|भाव|group|समूह|ग्रुप|ਕਿੰਨਾ/i,
    emotion: 'thinking',
    say: (who) =>
      who === 'staff'
        ? {
            en: 'Prices are per hour or per acre for each machine. Farmers in a group get the group rate by itself. You can manage groups on the Groups screen.',
            hi: 'हर मशीन का दाम घंटे या एकड़ के हिसाब से है। समूह वाले किसानों को समूह का रेट अपने आप मिलता है। समूह "Groups" पेज पर संभालिए।',
          }
        : {
            en: 'When you book, the app shows the price per hour or per acre before you confirm. If you are in a farmer group, the cheaper group rate is applied by itself.',
            hi: 'बुकिंग करते समय पक्का करने से पहले ही ऐप घंटे या एकड़ का दाम दिखा देता है। अगर आप किसी किसान समूह में हैं, तो सस्ता समूह रेट अपने आप लग जाता है।',
          },
    go: (who) => (who === 'staff' ? '/groups' : '/kisan/book'),
  },
  {
    id: 'myBookings',
    words: /my booking|status|token|when will|kab aayega|kab ayega|kab aaegi|कब आएगा|कब आएगी|मेरी बुकिंग|टोकन|queue|line|लाइन|कतार/i,
    emotion: 'neutral',
    say: (who) =>
      who === 'staff'
        ? { en: 'The Queue screen shows every token in order, and the public queue board lets farmers see their turn.', hi: 'Queue पेज पर सारे टोकन क्रम से दिखते हैं, और किसान सार्वजनिक बोर्ड पर अपनी बारी देख सकते हैं।' }
        : { en: 'Open My bookings to see each token, its day and time, and the operator. You also get an SMS when the time is fixed.', hi: '"मेरी बुकिंग" खोलिए, हर टोकन का दिन, समय और ऑपरेटर दिखेगा। समय तय होते ही SMS भी आता है।' },
    go: (who) => (who === 'staff' ? '/queue/manage' : who === 'farmer' ? '/kisan/bookings' : '/queue'),
  },
  {
    id: 'khata',
    words: /khata|bill|due|dues|owe|payment|pay back|udhaar|udhar|baki|baaki|hisab|hisaab|खाता|बिल|बकाया|उधार|बाकी|बाक़ी|हिसाब|भुगतान|ਖਾਤਾ/i,
    emotion: 'neutral',
    say: (who) =>
      who === 'staff'
        ? { en: 'Billing and khata shows every farmer\'s dues. From there you can send a bill link by SMS and set payment reminders.', hi: '"बिलिंग और खाता" में हर किसान का बकाया दिखता है। वहीं से SMS पर बिल का लिंक भेजिए और याद दिलाने के संदेश लगाइए।' }
        : { en: 'Your home screen shows what you owe, and My khata lists every bill. Each bill also comes to your phone as an SMS link.', hi: 'होम पेज पर दिखता है कि आपका कितना बाकी है, और "मेरा खाता" में हर बिल है। हर बिल का लिंक SMS से फ़ोन पर भी आता है।' },
    go: (who) => (who === 'staff' ? '/khata' : who === 'farmer' ? '/kisan' : undefined),
  },
  {
    id: 'book',
    words: /book|booking|need a|want a|tractor|rotavator|harvester|seed ?drill|reaper|machine|बुक|बुकिंग|ट्रैक्टर|रोटावेटर|हार्वेस्टर|सीड|मशीन|chahiye|चाहिए|ਬੁੱਕ/i,
    emotion: 'happy',
    say: (who) =>
      who === 'staff'
        ? {
            en: 'Open New booking, pick the farmer, machine and time. You can also tap the mic and say it in Hindi, like "Shivram kal subah 7 baje rotavator".',
            hi: '"नई बुकिंग" खोलिए, किसान, मशीन और समय चुनिए। माइक दबाकर हिंदी में भी बोल सकते हैं, जैसे "शिवराम कल सुबह 7 बजे रोटावेटर"।',
          }
        : who === 'guest'
          ? {
              en: 'First log in or sign up as a farmer on this page. Then tap Book a machine, pick the machine, field and day, and confirm. You get a token at once.',
              hi: 'पहले इसी पेज पर किसान के रूप में लॉग इन या साइन अप कीजिए। फिर "मशीन बुक करें" दबाइए, मशीन, खेत और दिन चुनिए और पक्का कीजिए। टोकन तुरंत मिल जाएगा।',
            }
          : {
              en: 'Tap Book a machine, choose the machine, your field and the day. The app shows the price and the first free time; tap Confirm and you get a token.',
              hi: '"मशीन बुक करें" दबाइए, मशीन, अपना खेत और दिन चुनिए। ऐप दाम और पहला खाली समय दिखाएगा; "बुकिंग पक्की करें" दबाते ही टोकन मिल जाएगा।',
            },
    go: (who) => (who === 'staff' ? '/bookings/new' : who === 'farmer' ? '/kisan/book' : undefined),
  },
  {
    id: 'language',
    words: /language|hindi|english|punjabi|bhojpuri|marwari|haryanvi|bhasha|भाषा|हिंदी|अंग्रेज़ी|पंजाबी|ਭਾਸ਼ਾ/i,
    emotion: 'happy',
    say: () => ({
      en: 'Tap the language button at the top and pick English, Hindi, Punjabi, Bhojpuri, Marwari or Haryanvi. I will talk in that language too.',
      hi: 'ऊपर भाषा वाला बटन दबाइए और अंग्रेज़ी, हिंदी, पंजाबी, भोजपुरी, मारवाड़ी या हरियाणवी चुनिए। मैं भी उसी भाषा में बात करूँगा।',
    }),
  },
  {
    id: 'diesel',
    words: /diesel|fuel|डीज़ल|डीजल|तेल/i,
    emotion: 'neutral',
    say: (who) =>
      who === 'operator'
        ? { en: 'Open Diesel fill, enter the litres and a photo of the meter, and save.', hi: '"डीज़ल भरा" खोलिए, लीटर और मीटर की फ़ोटो डालिए और सेव कीजिए।' }
        : { en: 'The Diesel screen shows every fill by machine, so you can spot waste early.', hi: '"डीज़ल" पेज पर हर मशीन का भरा हुआ डीज़ल दिखता है, ताकि बर्बादी जल्दी पकड़ में आए।' },
    go: (who) => (who === 'operator' ? '/op/diesel' : who === 'staff' ? '/diesel' : undefined),
  },
  {
    id: 'pay',
    words: /salary|wage|my pay|my hours|tankhwah|tankha|तनख्वाह|तनख़्वाह|मज़दूरी|मेरे घंटे|payroll/i,
    emotion: 'happy',
    say: (who) =>
      who === 'operator'
        ? { en: 'My hours and pay shows the hours you drove and what you earned this month.', hi: '"मेरे घंटे और पैसे" में इस महीने चलाए घंटे और कमाई दिखती है।' }
        : { en: 'Operator pay is worked out from their hours on the Operator pay screen.', hi: 'ऑपरेटर की तनख्वाह उनके घंटों से "Operator pay" पेज पर बनती है।' },
    go: (who) => (who === 'operator' ? '/op/pay' : who === 'staff' ? '/payroll' : undefined),
  },
  {
    id: 'dashboard',
    words: /dashboard|report|profit|income|whatsapp|pdf|share|munafa|मुनाफ़ा|मुनाफा|कमाई|रिपोर्ट|व्हाट्सएप/i,
    emotion: 'happy',
    say: () => ({
      en: 'The owner dashboard shows income, running cost, profit and dues by village. Pick Today, Week or Season, then Share as PDF or Share on WhatsApp.',
      hi: 'मालिक के डैशबोर्ड पर कमाई, खर्च, मुनाफ़ा और गाँव के हिसाब से बकाया दिखता है। आज, हफ़्ता या सीज़न चुनिए, फिर PDF या WhatsApp पर भेजिए।',
    }),
    go: (who) => (who === 'staff' ? '/dashboard' : undefined),
  },
  {
    id: 'tools',
    words: /small tool|tools|sprayer|spray|औज़ार|औजार|स्प्रे/i,
    emotion: 'neutral',
    say: () => ({
      en: 'Small tools like sprayers are lent from the Small tools screen, and overdue ones are listed so nothing is lost.',
      hi: 'स्प्रेयर जैसे छोटे औज़ार "छोटे औज़ार" पेज से दिए जाते हैं, और देर वाले अलग दिखते हैं ताकि कुछ खोए नहीं।',
    }),
    go: (who) => (who === 'staff' ? '/tools' : undefined),
  },
  {
    id: 'field',
    words: /field|acre|land|khet|zameen|jameen|खेत|ज़मीन|जमीन|एकड़|बीघा|crop|fasal|फसल/i,
    emotion: 'neutral',
    say: (who) =>
      who === 'staff'
        ? { en: 'Open the farmer\'s profile under Farmers and tap Add field to save a new field with its acres and crop.', hi: '"किसान" में किसान की प्रोफ़ाइल खोलिए और "खेत जोड़ें" से नया खेत एकड़ और फसल के साथ सेव कीजिए।' }
        : { en: 'Your fields are on your home screen. Your first field is saved when you sign up; for another field, ask the Dharti office to add it.', hi: 'आपके खेत होम पेज पर हैं। पहला खेत साइन अप के समय सेव होता है; दूसरा खेत जोड़ने के लिए Dharti दफ़्तर से कहिए।' },
    go: (who) => (who === 'staff' ? '/farmers' : who === 'farmer' ? '/kisan' : undefined),
  },
  {
    id: 'who',
    words: /who are you|your name|kaun ho|naam kya|कौन हो|नाम क्या|आप कौन|ਕੌਣ/i,
    emotion: 'happy',
    say: () => ({
      en: 'I am Ramu, an old farmer from your area. I spent fifty years in the fields, and now I help you use Dharti.',
      hi: 'मैं रामू हूँ, आपके इलाके का एक बूढ़ा किसान। पचास साल खेतों में बिताए, अब आपको Dharti चलाना सिखाता हूँ।',
    }),
  },
  {
    id: 'greet',
    words: /^(hi|hello|hey|namaste|namaskar|ram ram|sat sri akal)\b|नमस्ते|नमस्कार|राम राम|ਸਤ ਸ੍ਰੀ/i,
    emotion: 'happy',
    say: () => ({ en: 'Ram Ram! How can I help you today?', hi: 'राम राम! बताइए, आज मैं आपकी क्या मदद करूँ?' }),
  },
  {
    id: 'help',
    words: /help|what can you|how to use|guide|madad|मदद|कैसे चलाऊं|कैसे चलाएं|सिखाओ/i,
    emotion: 'happy',
    say: (who) =>
      who === 'staff'
        ? { en: 'I can guide you through bookings, the schedule, rain queue, khata, machines, diesel and the owner report. Just ask.', hi: 'मैं बुकिंग, शेड्यूल, बारिश की लाइन, खाता, मशीनें, डीज़ल और मालिक की रिपोर्ट, सब समझा सकता हूँ। बस पूछिए।' }
        : { en: 'I can help you sign up, book a machine, understand prices and rain tokens, and read your khata. Just ask.', hi: 'मैं साइन अप, मशीन बुक करना, दाम और बारिश का टोकन समझना, और खाता देखना, सब में मदद कर सकता हूँ। बस पूछिए।' },
  },
]

const FALLBACK: Say = {
  en: 'Hmm, I did not quite understand. You can ask me about booking a machine, prices, rain tokens, your khata or your password.',
  hi: 'हम्म, मैं ठीक से समझ नहीं पाया। आप मुझसे मशीन बुकिंग, दाम, बारिश का टोकन, खाता या पासवर्ड के बारे में पूछ सकते हैं।',
}

export function offlineReply(question: string, lang: string, page: string): Reply {
  const who = audience(page)
  const pick = (s: Say) => (lang === 'en' ? s.en : s.hi)
  const q = ` ${question.toLowerCase()} `
  const hit = INTENTS.find((i) => i.words.test(q.trim()) || i.words.test(q))
  if (!hit) return { text: pick(FALLBACK), emotion: 'thinking' }
  return { text: pick(hit.say(who)), emotion: hit.emotion, go: hit.go?.(who) }
}
