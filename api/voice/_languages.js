export const speechLocales = [
  {code:'auto',label:'Hindi / Hinglish / English · Auto'},
  {code:'hi-IN',label:'हिंदी / Hinglish'}, {code:'en-IN',label:'English (India)'},
  {code:'bn-IN',label:'বাংলা'}, {code:'mr-IN',label:'मराठी'}, {code:'gu-IN',label:'ગુજરાતી'},
  {code:'ta-IN',label:'தமிழ்'}, {code:'te-IN',label:'తెలుగు'}, {code:'kn-IN',label:'ಕನ್ನಡ'},
];
export function recognitionLanguage(value) {
  return speechLocales.find(l => l.code.split('-')[0] === String(value).split('-')[0])?.code.split('-')[0] ?? 'hi';
}
