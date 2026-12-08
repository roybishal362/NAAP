// Held-out phrasings, written AFTER the rules and never used to tune them. The score is reported, not forced.
export const HELDOUT: [string, string][] = [
  ['आज कौन कौन आएगा कपड़ा लेने', 'list:due'], ['aaj ki delivery batao', 'list:due'], ["today's pickups", 'list:due'],
  ['कल क्या क्या देना है', 'list:tomorrow'], ['tomorrow ki delivery', 'list:tomorrow'],
  ['इस हफ्ते कितनी डिलीवरी हैं', 'list:week'], ['kaunse order late ho gaye', 'list:late'], ['any overdue orders?', 'list:late'],
  ['तैयार कपड़े कौन से हैं', 'list:ready'], ['what is ready for pickup', 'list:ready'],
  ['उधार किसका है', 'list:collect'], ['kis kis ka paisa dena baki hai', 'list:collect'], ['बाजार में कुल कितना उधार है', 'money:owed'],
  ['aaj ki kamai kitni hui', 'money:today'], ['आज कितना पैसा आया', 'money:today'], ['what did we earn this week', 'money:week'],
  ['आज का प्लान क्या है', 'brief'],
  ['प्रिया का हिसाब कितना है', 'balance:प्रिया'], ['babita pe kitna baaki hai', 'balance:बबीता'],
  ['प्रिया का ब्लाउज बन गया', 'set:प्रिया:ready'], ['babita ka silai me hai', 'set:बबीता:stitching'], ['रिंकी अपना कपड़ा ले गई', 'set:रिंकी:delivered'], ['mohan lal ka kurta cut ho gaya', 'set:Mohan Lal:cutting'],
  ['निशा का कुर्ती कब तक बनेगा', 'where:निशा'], ['priya ka blouse ban gaya kya', 'where:प्रिया'],
  ['प्रिया ने पांच सौ रुपये दे दिए', 'pay:प्रिया:500'], ['babita ne 200 online bheje', 'pay:बबीता:200:upi'], ['rinki se 300 mile', 'pay:रिंकी:300'],
  ['प्रिया को मैसेज कर दो', 'remind:प्रिया'], ['send reminder to babita', 'remind:बबीता'],
];
