export const HAIRSTYLE_CATALOG = [
  {
    id: 'textured-quiff',
    gender: 'men',
    nameEn: 'Textured Quiff',
    nameHi: 'टेक्सचर्ड क्विफ',
    descEn: 'Lifted matte volume up front with tapered sides',
    descHi: 'आगे हल्का वॉल्यूम और साफ टेपर्ड साइड्स',
    reasonEn: 'Adds vertical lift that sharpens softer cheeks and balances rounded or oval proportions.',
    reasonHi: 'ऊपर से हल्की ऊँचाई देता है, जिससे चेहरा ज़्यादा शार्प और बैलेंस्ड लगता है।',
    scaleBoost: 0.99,
    offsetYRatio: -0.015,
    shapeScores: { oval: 96, round: 98, square: 91, heart: 94, diamond: 88, oblong: 82 },
  },
  {
    id: 'classic-sidepart',
    gender: 'men',
    nameEn: 'Classic Side Part',
    nameHi: 'क्लासिक साइड पार्ट',
    descEn: 'Timeless groomed part for formal and everyday looks',
    descHi: 'ऑफिस और डेली दोनों के लिए क्लीन और स्मार्ट लुक',
    reasonEn: 'Creates a crisp diagonal line that complements square jaws and balanced oval faces.',
    reasonHi: 'साफ साइड पार्टिंग जॉलाइन को उभारती है और स्क्वायर या ओवल फेस पर बहुत जँचती है।',
    scaleBoost: 0.98,
    offsetYRatio: -0.01,
    shapeScores: { oval: 95, round: 89, square: 97, heart: 90, diamond: 91, oblong: 93 },
  },
  {
    id: 'pompadour-fade',
    gender: 'men',
    nameEn: 'Pompadour Fade',
    nameHi: 'पॉम्पडोर फेड',
    descEn: 'High swept volume with sleek sculpted temples',
    descHi: 'हाई स्वैप्ट वॉल्यूम और शार्प टेम्पल फेड',
    reasonEn: 'Strong crown height elongates rounder faces and adds bold structure to diamond shapes.',
    reasonHi: 'क्राउन पर बढ़िया वॉल्यूम राउंड और डायमंड चेहरे को लंबा और आकर्षक लुक देता है।',
    scaleBoost: 0.99,
    offsetYRatio: -0.015,
    shapeScores: { oval: 93, round: 96, square: 92, heart: 88, diamond: 95, oblong: 78 },
  },
  {
    id: 'french-crop',
    gender: 'men',
    nameEn: 'French Crop',
    nameHi: 'फ्रेंच क्रॉप',
    descEn: 'Short choppy fringe for an effortless modern edge',
    descHi: 'छोटा टेक्सचर्ड फ्रिंज और कूल मॉडर्न स्टाइल',
    reasonEn: 'Short forward fringe gently breaks up taller foreheads and flatters oblong and square faces.',
    reasonHi: 'माथे को थोड़ा कवर करके लंबे या चौड़े फेस को शानदार प्रपोर्शन देता है।',
    scaleBoost: 1.01,
    offsetYRatio: 0.055,
    shapeScores: { oval: 90, round: 80, square: 94, heart: 92, diamond: 93, oblong: 98 },
  },
  {
    id: 'curtain-flow',
    gender: 'men',
    nameEn: 'Curtain Flow',
    nameHi: 'कर्टेन फ्लो',
    descEn: 'Feathered center part that frames cheekbones naturally',
    descHi: 'सेंटर पार्टेड फेदर्ड लेयर्स जो चीकबोन्स को फ्रेम करें',
    reasonEn: 'Soft temple waves soften strong jawlines and add width around narrow cheekbones.',
    reasonHi: 'सॉफ्ट वेवी साइड्स शार्प जॉलाइन को स्मूद करती हैं और डायमंड/हार्ट फेस पर खूब फबती हैं।',
    scaleBoost: 0.99,
    offsetYRatio: 0.01,
    shapeScores: { oval: 94, round: 85, square: 90, heart: 97, diamond: 96, oblong: 95 },
  },
  {
    id: 'layered-bob',
    gender: 'women',
    nameEn: 'Layered Bob',
    nameHi: 'लेयर्ड बॉब',
    descEn: 'Sleek chin-length layers curving softly toward the jaw',
    descHi: 'चिन-लेंथ स्लीक लेयर्स जो चेहरे को खूबसूरती से घेरती हैं',
    reasonEn: 'Inward chin-length curves define the jawline cleanly and shine on oval and heart faces.',
    reasonHi: 'अंदर की ओर मुड़ती लेयर्स चेहरे को शार्प और ग्रेसफुल बनाती हैं।',
    scaleBoost: 0.98,
    offsetYRatio: 0.005,
    shapeScores: { oval: 97, round: 86, square: 90, heart: 95, diamond: 93, oblong: 91 },
  },
  {
    id: 'soft-waves',
    gender: 'women',
    nameEn: 'Long Soft Waves',
    nameHi: 'लॉन्ग सॉफ्ट वेव्स',
    descEn: 'Effortless cascading waves with warm natural movement',
    descHi: 'लंबे सॉफ्ट लहराते बाल जो हर लुक को क्लासिक बनाएं',
    reasonEn: 'Flowing mid-to-low waves soften angular jaws and create balanced elegance for square faces.',
    reasonHi: 'नीचे की सॉफ्ट वेव्स चेहरे को लंबा और सौम्य लुक देती हैं, खासकर स्क्वायर व ओवल फेस पर।',
    scaleBoost: 0.95,
    offsetYRatio: 0.01,
    shapeScores: { oval: 96, round: 94, square: 98, heart: 92, diamond: 94, oblong: 89 },
  },
  {
    id: 'curtain-bangs',
    gender: 'women',
    nameEn: 'Curtain Bangs',
    nameHi: 'कर्टेन बैंग्स',
    descEn: 'Airy parted bangs swooping softly over the temples',
    descHi: 'हल्के फेस-फ्रेमिंग बैंग्स जो माथे को सॉफ्ट लुक दें',
    reasonEn: 'Wispy parted strands highlight the eyes and effortlessly balance wider cheeks or taller foreheads.',
    reasonHi: 'माथे के किनारों पर हल्की लेयर्स आँखों को हाईलाइट करती हैं और चेहरे को परफेक्ट बैलेंस देती हैं।',
    scaleBoost: 0.96,
    offsetYRatio: 0.025,
    shapeScores: { oval: 95, round: 96, square: 93, heart: 98, diamond: 95, oblong: 97 },
  },
  {
    id: 'textured-pixie',
    gender: 'women',
    nameEn: 'Textured Pixie',
    nameHi: 'टेक्सचर्ड पिक्सी',
    descEn: 'Chic feathered short cut with side-swept top layers',
    descHi: 'स्टाइलिश शॉर्ट कट, हल्की साइड-स्वैप्ट लेयर्स के साथ',
    reasonEn: 'Highlights delicate bone structure and opens up the neckline on oval, heart, and diamond faces.',
    reasonHi: 'चीकबोन्स और नेकलाइन को खूबसूरती से उभारता है — खासकर ओवल और हार्ट फेस के लिए।',
    scaleBoost: 1.00,
    offsetYRatio: 0.04,
    shapeScores: { oval: 94, round: 82, square: 86, heart: 96, diamond: 97, oblong: 84 },
  },
];

export const COLOR_SHADES = [
  { id: 'natural', labelEn: 'Natural', labelHi: 'नेचुरल', hex: '#2f241f', defaultIntensity: 0 },
  { id: 'jet-black', labelEn: 'Jet Black', labelHi: 'जेट ब्लैक', hex: '#141315', defaultIntensity: 68 },
  { id: 'espresso', labelEn: 'Espresso', labelHi: 'एस्प्रेसो', hex: '#3d281c', defaultIntensity: 58 },
  { id: 'chestnut', labelEn: 'Chestnut', labelHi: 'चेस्टनट', hex: '#6c3b23', defaultIntensity: 64 },
  { id: 'auburn', labelEn: 'Auburn', labelHi: 'ऑबर्न', hex: '#7c3424', defaultIntensity: 62 },
  { id: 'caramel', labelEn: 'Caramel', labelHi: 'कैरामेल', hex: '#9f6e3c', defaultIntensity: 58 },
  { id: 'ash-silver', labelEn: 'Ash Silver', labelHi: 'ऐश सिल्वर', hex: '#8b8d91', defaultIntensity: 72 },
];

export const FACE_SHAPES = {
  oval: {
    en: 'Oval Face',
    hi: 'ओवल (अंडाकार) चेहरा',
    adviceEn: 'Well-balanced forehead and jaw proportions give you freedom to carry almost every hairstyle effortlessly.',
    adviceHi: 'आपका माथा और जॉलाइन एकदम बैलेंस्ड है — लगभग हर मॉडर्न हेयरस्टाइल आप पर शानदार लगेगी।',
  },
  round: {
    en: 'Round Face',
    hi: 'राउंड (गोल) चेहरा',
    adviceEn: 'Adding height on top and cleaner sides creates natural definition and subtly elongates the face.',
    adviceHi: 'ऊपर से हल्का वॉल्यूम और साइड्स साफ रखने से चेहरा ज़्यादा शार्प और लंबा दिखता है।',
  },
  square: {
    en: 'Square Face',
    hi: 'स्क्वायर (चौकोर) चेहरा',
    adviceEn: 'Soft texture, waves, or a crisp side part highlights your strong jawline while keeping angles refined.',
    adviceHi: 'सॉफ्ट वेव्स, टेक्सचर या क्लासिक साइड पार्ट आपकी मज़बूत जॉलाइन को बहुत आकर्षक बनाता है।',
  },
  heart: {
    en: 'Heart Face',
    hi: 'हार्ट शेप चेहरा',
    adviceEn: 'Balanced temple volume and airy framing strands harmonize a wider forehead with a tapered chin.',
    adviceHi: 'माथे और चिन को बैलेंस करने के लिए फेस-फ्रेमिंग लेयर्स या कर्टेन स्टाइल सबसे बढ़िया हैं।',
  },
  diamond: {
    en: 'Diamond Face',
    hi: 'डायमंड शेप चेहरा',
    adviceEn: 'Fullness around the crown and forehead softens prominent cheekbones for a harmonious silhouette.',
    adviceHi: 'कंधे/चिन और माथे के पास हल्का वॉल्यूम आपकी चीकबोन्स को बेहतरीन तरीके से बैलेंस करता है।',
  },
  oblong: {
    en: 'Oblong Face',
    hi: 'लंबोतरा (ऑब्लॉन्ग) चेहरा',
    adviceEn: 'Fringes, curtain bangs, and subtle side width visually shorten face length and add balanced fullness.',
    adviceHi: 'माथे पर हल्का फ्रिंज या साइड वॉल्यूम चेहरे की लंबाई को खूबसूरती से बैलेंस करता है।',
  },
};

export function scoreStylesForShape(shapeKey, preferredGender = null) {
  const shape = FACE_SHAPES[shapeKey] ? shapeKey : 'oval';
  return HAIRSTYLE_CATALOG
    .map((style) => {
      const base = style.shapeScores[shape] ?? 86;
      return { ...style, matchScore: base };
    })
    .sort((a, b) => {
      if (preferredGender && a.gender !== b.gender) {
        if (a.gender === preferredGender) return -1;
        if (b.gender === preferredGender) return 1;
      }
      return b.matchScore - a.matchScore;
    });
}
