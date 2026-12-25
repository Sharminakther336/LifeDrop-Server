// Blood-donation chatbot.
//   POST /api/chat  { message } -> { reply, source: "ai" | "local" }
//
// If OPENAI_API_KEY is set, an OpenAI-compatible chat API is called.
// Otherwise (or on any failure) a built-in Banglish/English knowledge
// fallback answers, so the chatbot always works in the demo.
import { Router } from 'express';
import { env } from '../../config/env.js';
import { asyncHandler, requireString, sendSuccess } from '../../utils/http.js';

export const chatRouter = Router();

const SYSTEM_PROMPT = `You are LifeDrop Assistant, a friendly helper for a blood donation website in Bangladesh.
Answer in the same language style as the user (English or Roman Bengali / Banglish).
Only discuss blood donation: eligibility, preparation, process, aftercare, frequency,
blood group compatibility, finding donors, and creating donation requests.
Keep answers short, warm and practical. Encourage urgent cases to create a donation
request on LifeDrop and contact the hospital directly.
Always end medical answers with a short disclaimer that this is general information,
not medical advice, and a doctor/blood bank makes the final decision.`;

const DISCLAIMER =
  '\n\nNote: Eta general information, medical advice na. Final decision doctor / blood bank nibe.';

// Who can receive from whom (red blood cells).
const COMPATIBILITY = {
  'O-': 'O- donor sobaike dite pare (universal donor). O- patient shudhu O- thekei nite pare.',
  'O+': 'O+ donor O+, A+, B+, AB+ ke dite pare. O+ patient O+ ar O- theke nite pare.',
  'A-': 'A- donor A-, A+, AB-, AB+ ke dite pare. A- patient A- ar O- theke nite pare.',
  'A+': 'A+ donor A+ ar AB+ ke dite pare. A+ patient A+, A-, O+, O- theke nite pare.',
  'B-': 'B- donor B-, B+, AB-, AB+ ke dite pare. B- patient B- ar O- theke nite pare.',
  'B+': 'B+ donor B+ ar AB+ ke dite pare. B+ patient B+, B-, O+, O- theke nite pare.',
  'AB-': 'AB- donor AB- ar AB+ ke dite pare. AB- patient AB-, A-, B-, O- theke nite pare.',
  'AB+': 'AB+ patient sob group thekei nite pare (universal recipient). AB+ donor shudhu AB+ ke dite pare.',
};

function localReply(rawMessage) {
  const msg = rawMessage.toLowerCase();
  const has = (...words) => words.some((w) => msg.includes(w));

  // Blood group compatibility, e.g. "A+ kar theke nite pare?"
  const groupMatch = msg.toUpperCase().match(/\b(AB|A|B|O)\s*([+-])/);
  if (groupMatch && has('compatib', 'dite pare', 'nite pare', 'receive', 'donate to', 'kar', 'kake', 'match')) {
    return COMPATIBILITY[`${groupMatch[1]}${groupMatch[2]}`] + DISCLAIMER;
  }
  if (has('universal')) {
    return 'O- holo universal donor (sobaike dite pare), ar AB+ holo universal recipient (sobar theke nite pare).' + DISCLAIMER;
  }
  if (has('urgent', 'emergency', 'joruri', 'need blood', 'rokto lagbe', 'blood lagbe', 'rokto dorkar')) {
    return (
      'Joruri rokto lagle: 1) LifeDrop e login kore "Create Donation Request" e patient er blood group, district, upazila, hospital ar date diye request korun - eta public list e dekhabe. ' +
      '2) "Search Donors" page e blood group + district diye donor khujun. 3) Hospital er blood bank eo jogajog korun. ' +
      'Request e phone number shoho sothik information din, tahole donor druto jogajog korte parbe.'
    );
  }
  if (has('eligib', 'ke dite pare', 'kara dite', 'boyosh', 'age limit', 'koto bochor', 'weight', 'ojon', 'can i donate', 'ami ki dite', 'joggo')) {
    return (
      'Sadharonoto blood dite parben jodi: boyosh 18-60 bochor, ojon kompokkhe 50 kg, sustho thaken, hemoglobin thik thake, ' +
      'goto 3-4 mashe blood na diye thaken, ar kono serious osukh/infection na thake. ' +
      'Donation er age blood bank chhoto ekta screening test kore final decision ney.' + DISCLAIMER
    );
  }
  if (has('prepar', 'prostuti', 'age ki', 'before donat', 'khabar', 'eat', 'ghum')) {
    return (
      'Blood deyar age: valo ghum din, halka khabar khan (khali pete jaben na), prochur pani khan, ' +
      'ager din alcohol/otirikto tel-moshla avoid korun, ar ID card niye jan. Donation er din tight sleeve er jama na porai valo.'
    );
  }
  if (has('process', 'poddoti', 'kivabe', 'how to donate', 'koto somoy', 'how long', 'step')) {
    return (
      'Process ta simple: 1) Registration + chhoto health questionnaire, 2) hemoglobin/blood pressure check, ' +
      '3) blood collection (matro 8-10 minute, pray 350-450 ml), 4) 10-15 minute rest + juice/snacks. ' +
      'Shob miliye 30-45 minute lage.'
    );
  }
  if (has('after', 'pore ki', 'aftercare', 'matha ghur', 'dizzy', 'weak', 'durbol')) {
    return (
      'Blood deyar pore: 10-15 minute boshe rest nin, pani/juice khan, oi din vari kaj/exercise avoid korun, ' +
      'bandage koyek ghonta rakhun. Matha ghurle shuye porun ar pa uchu korun. Beshi kharap lagle doctor ke janaben.' + DISCLAIMER
    );
  }
  if (has('frequency', 'koto din por', 'koybar', 'how often', 'abar dite', 'gap')) {
    return (
      'Sustho purush sadharonoto proti 3 mash por por, ar mohila proti 4 mash por por whole blood dite paren. ' +
      'Platelet donation aro ghono ghono kora jay, kintu blood bank er poramorsho mene cholun.' + DISCLAIMER
    );
  }
  if (has('pain', 'betha', 'safe', 'nirapod', 'risk', 'infection', 'sui')) {
    return (
      'Blood deya sadharonoto nirapod. Sui fotanor somoy halka betha lagte pare, erpor temon kichu na. ' +
      'Sterile, ekbar-baboharer needle use hoy, tai infection er risk nei bollei chole. Apnar shorir 24-48 ghontay fluid puron kore ney.'
    );
  }
  if (has('tattoo', 'piercing')) {
    return 'Tattoo/piercing er por sadharonoto 6 mash (kono kono jaygay 12 mash) wait korte hoy, tarpor blood deya jay. Blood bank e age jiggesh kore niben.' + DISCLAIMER;
  }
  if (has('pregnan', 'gorvoboti', 'period', 'masik')) {
    return 'Gorvoboti obosthay blood deya jay na; delivery er por sadharonoto 6-12 mash wait korte hoy. Period cholakale sustho thakle oneke dite paren, tobe hemoglobin check kore blood bank decision nibe.' + DISCLAIMER;
  }
  if (has('medicine', 'osudh', 'antibiotic', 'diabetes', 'pressure')) {
    return 'Kichu osudh (jemon antibiotic) cholakale ba diabetes/high pressure control e na thakle blood deya jay na. Ki osudh khacchen ta blood bank ke obosshoi janaben, tara screening e decision nibe.' + DISCLAIMER;
  }
  if (has('hemoglobin', 'hb')) {
    return 'Blood deyar jonno hemoglobin sadharonoto purushder kompokkhe 13 g/dL ar mohilader 12 g/dL thaka lage. Kom thakle iron-jatio khabar (kolija, shak, dal, khejur) kheye pore abar try korun.' + DISCLAIMER;
  }
  if (has('where', 'kothay', 'search donor', 'donor khuj', 'find donor')) {
    return 'LifeDrop er "Search Donors" page e blood group, district ar upazila diye donor khujte parben. Echara public "Donation Requests" list e pending request gulo dekha jay - apni chaile sekhan theke donate korte parben.';
  }
  if (has('register', 'account', 'sign up', 'join', 'donor hote')) {
    return 'Donor hote chaile LifeDrop e Register korun, profile e blood group, district ar upazila din. Tahole donor search e apnake pawa jabe, ar apni donation request eo respond korte parben.';
  }
  if (has('fund', 'donation money', 'taka', 'stripe', 'payment')) {
    return 'LifeDrop er Funding page theke Stripe (test mode) diye fund donate korte parben. Eta assignment demo, tai test card 4242 4242 4242 4242 use korun - real taka katbe na.';
  }
  if (/^(hello|hi|hey|salam|assalamu)\b/.test(msg.trim())) {
    return 'Assalamu alaikum! Ami LifeDrop Assistant. Blood donation niye jekono proshno korun - eligibility, prostuti, process, blood group compatibility, ba joruri rokto lagle ki korben.';
  }
  if (has('thank', 'dhonnobad', 'shukriya')) {
    return 'Apnakeo dhonnobad! Ek bag rokto 3 jon porjonto manusher jibon bachate pare. Sustho thakun, ar somoy hole blood din. ❤️';
  }
  return (
    'Ami blood donation niye help korte pari. Jiggesh korte paren: "Ke blood dite pare?", "Blood deyar age prostuti ki?", ' +
    '"A+ kar theke nite pare?", "Koto din por por blood deya jay?", ba "Joruri rokto lagle ki korbo?"'
  );
}

async function aiReply(message) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(`${env.openaiBaseUrl}/chat/completions`, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.openaiApiKey}`,
      },
      body: JSON.stringify({
        model: env.openaiModel,
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: message },
        ],
        temperature: 0.5,
        max_tokens: 400,
      }),
    });
    if (!response.ok) throw new Error(`AI API responded ${response.status}`);
    const data = await response.json();
    const reply = data?.choices?.[0]?.message?.content?.trim();
    if (!reply) throw new Error('AI API returned an empty reply');
    return reply;
  } finally {
    clearTimeout(timeout);
  }
}

chatRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const message = requireString(req.body?.message, 'message', { max: 2000 });

    if (env.openaiApiKey) {
      try {
        const reply = await aiReply(message);
        return sendSuccess(res, { reply, source: 'ai' });
      } catch (error) {
        // Never fail the chat because the AI provider is down.
        console.warn('AI chat failed, using local fallback:', error.message);
      }
    }
    return sendSuccess(res, { reply: localReply(message), source: 'local' });
  }),
);
