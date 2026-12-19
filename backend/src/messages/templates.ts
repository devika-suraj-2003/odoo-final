// Hindi and English text for every farmer message. Keep the event names and the {placeholders}:
// the list each event receives is in API.md, "Message events". {farmerName} is always available.
// Use the same placeholders in hi and en.

export const templates = {
  BOOKING_CONFIRMED: {
    hi: "राम राम {farmerName} जी, आपका {machine} {date} को {time} बजे आएगा। टोकन #{token}। - धरती",
    en: "Ram Ram {farmerName} ji, your {machine} will come on {date} at {time}. Token #{token}. - Dharti",
  },
  TOKEN_ISSUED: {
    hi: "राम राम {farmerName} जी, {machine} के लिए आपका टोकन #{token} है। - धरती",
    en: "Ram Ram {farmerName} ji, your token for the {machine} is #{token}. - Dharti",
  },
  MISSED_CALL_ACK: {
    hi: "राम राम, आपका कॉल मिला। टोकन #{token}। हम जल्दी वापस कॉल करेंगे। - धरती",
    en: "Ram Ram, we got your call. Token #{token}. We will call you back soon. - Dharti",
  },
  RAIN_WAITING: {
    hi: "राम राम {farmerName} जी, बुकिंग दर्ज है। 100 मिमी बारिश होते ही {machine} आएगा। टोकन #{token}। - धरती",
    en: "Ram Ram {farmerName} ji, your booking is saved. The {machine} will come after 100 mm rain. Token #{token}. - Dharti",
  },
  SEED_DRILL_CONFIRMED: {
    hi: "राम राम {farmerName} जी, 100 मिमी बारिश हो गई। सीड ड्रिल {date} को {time} बजे आएगा। टोकन #{token}। - धरती",
    en: "Ram Ram {farmerName} ji, 100 mm rain is reached. Your seed drill will come on {date} at {time}. Token #{token}. - Dharti",
  },
  RAIN_DELAY: {
    hi: "राम राम {farmerName} जी, बारिश के कारण {machine} अब {date} को {time} बजे आएगा। टोकन #{token}। - धरती",
    en: "Ram Ram {farmerName} ji, because of rain your {machine} will now come on {date} at {time}. Token #{token}. - Dharti",
  },
  BREAKDOWN_NEW_TIME: {
    hi: "राम राम {farmerName} जी, मशीन खराब होने से {machine} अब {date} को {time} बजे आएगा। टोकन #{token}। - धरती",
    en: "Ram Ram {farmerName} ji, a machine broke down. Your {machine} will now come on {date} at {time}. Token #{token}. - Dharti",
  },
  OPERATOR_ON_WAY: {
    hi: "राम राम {farmerName} जी, {operatorName} {machine} लेकर निकल चुके हैं। टोकन #{token}। - धरती",
    en: "Ram Ram {farmerName} ji, {operatorName} is on the way with the {machine}. Token #{token}. - Dharti",
  },
  JOB_OTP: {
    hi: "राम राम {farmerName} जी, काम पूरा हुआ। ऑपरेटर को यह कोड बताएं: {otp}। - धरती",
    en: "Ram Ram {farmerName} ji, the work is done. Tell the operator this code: {otp}. - Dharti",
  },
  BILL_READY: {
    hi: "राम राम {farmerName} जी, आपका बिल ₹{amount} है। बिल देखें: {link} - धरती",
    en: "Ram Ram {farmerName} ji, your bill is Rs {amount}. See it here: {link} - Dharti",
  },
  PAYMENT_RECEIVED: {
    hi: "राम राम {farmerName} जी, ₹{amount} मिले। बाकी ₹{balance}। धन्यवाद। - धरती",
    en: "Ram Ram {farmerName} ji, we received Rs {amount}. Balance Rs {balance}. Thank you. - Dharti",
  },
  PAYMENT_REMINDER: {
    hi: "राम राम {farmerName} जी, आपका ₹{amount} बाकी है। बिल देखें: {link} - धरती",
    en: "Ram Ram {farmerName} ji, Rs {amount} is pending. See your bill: {link} - Dharti",
  },
  TOOL_DUE_TOMORROW: {
    hi: "राम राम {farmerName} जी, {tool} कल {date} को लौटाना है। - धरती",
    en: "Ram Ram {farmerName} ji, please return {tool} tomorrow, {date}. - Dharti",
  },
  TOOL_OVERDUE: {
    hi: "राम राम {farmerName} जी, {tool} {days} दिन लेट है। देरी पर ₹300 रोज़ लगता है। - धरती",
    en: "Ram Ram {farmerName} ji, {tool} is {days} days late. The late fee is Rs 300 a day. - Dharti",
  },
  DEPOSIT_REFUND: {
    hi: "राम राम {farmerName} जी, {tool} वापस मिला। जमा में से ₹{amount} लौटाए। - धरती",
    en: "Ram Ram {farmerName} ji, we got {tool} back. Rs {amount} of your deposit is refunded. - Dharti",
  },
  FARMER_CODE: {
    hi: "राम राम, धरती ऐप के लिए आपका कोड {otp} है। यह 10 मिनट चलेगा। किसी को न बताएं। - धरती",
    en: "Ram Ram, your code for the Dharti app is {otp}. It works for 10 minutes. Do not share it. - Dharti",
  },
  STUBBLE_WARNING: {
    hi: "राम राम {farmerName} जी, पराली न जलाएं: एक साल किसान सम्मान निधि और MSP बंद हो सकती है। स्ट्रॉ रीपर बुक करें। - धरती",
    en: "Ram Ram {farmerName} ji, please do not burn stubble: you can lose Kisan Samman Nidhi and MSP sales for a year. Book a straw reaper. - Dharti",
  },
} as const satisfies Record<string, { hi: string; en: string }>;

export type MessageEvent = keyof typeof templates;
