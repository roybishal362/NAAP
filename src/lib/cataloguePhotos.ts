export interface CataloguePhoto {
  title: string; credit: string; source: string; license: string; licenseUrl: string; cropped: boolean;
}

// Photo credits belong to the garment reference, independently of the shop’s designs and cloth.
export const cataloguePhotos: Record<string,CataloguePhoto> = {
  "bandhgala": {
    "title": "Bearded man in white traditional wear",
    "credit": "Adnan Mughal Photographer",
    "source": "https://www.pexels.com/photo/bearded-man-in-white-traditional-wear-9870336/",
    "license": "Pexels",
    "licenseUrl": "https://www.pexels.com/license/",
    "cropped": true
  },
  "blouse": {
    "title": "Choli (blouse) for wedding from India, Honolulu Museum of Art 3988.1",
    "credit": "Hiart",
    "source": "https://commons.wikimedia.org/wiki/File:Choli_(blouse)_for_wedding_from_India,_Honolulu_Museum_of_Art_3988.1.JPG",
    "license": "CC0",
    "licenseUrl": "https://creativecommons.org/publicdomain/zero/1.0/deed.en",
    "cropped": false
  },
  "churidar": {
    "title": "Aruna Irani still3",
    "credit": "Bollywood Hungama",
    "source": "https://commons.wikimedia.org/wiki/File:Aruna_Irani_still3.jpg",
    "license": "CC BY 3.0",
    "licenseUrl": "https://creativecommons.org/licenses/by/3.0",
    "cropped": true
  },
  "coat": {
    "title": "Navy Blazer (51011161195)",
    "credit": "ajay_suresh",
    "source": "https://commons.wikimedia.org/wiki/File:Navy_Blazer_(51011161195).jpg",
    "license": "CC BY 2.0",
    "licenseUrl": "https://creativecommons.org/licenses/by/2.0",
    "cropped": true
  },
  "frock": {
    "title": "Dress, girl's (AM 1996.207.9-1)",
    "credit": "Auckland War Memorial Museum",
    "source": "https://commons.wikimedia.org/wiki/File:Dress,_girl%27s_(AM_1996.207.9-1).jpg",
    "license": "CC BY 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by/4.0",
    "cropped": false
  },
  "gown": {
    "title": "Charles James red velvet and satin evening gown, 1955 01",
    "credit": "Photographer working for Rhode Island School of Design Museum of Art",
    "source": "https://commons.wikimedia.org/wiki/File:Charles_James_red_velvet_and_satin_evening_gown,_1955_01.jpg",
    "license": "CC0",
    "licenseUrl": "https://creativecommons.org/publicdomain/zero/1.0/deed.en",
    "cropped": false
  },
  "kurta": {
    "title": "Man in traditional white kurta standing confidently",
    "credit": "Ali Jafar",
    "source": "https://www.pexels.com/photo/man-in-traditional-white-kurta-standing-confidently-40366336/",
    "license": "Pexels",
    "licenseUrl": "https://www.pexels.com/license/",
    "cropped": true
  },
  "kurti": {
    "title": "Photo of a woman wearing a traditional red kurti",
    "credit": "Muneeb Malhotra",
    "source": "https://www.pexels.com/photo/photo-of-a-woman-wearing-a-traditional-red-kurti-20702676/",
    "license": "Pexels",
    "licenseUrl": "https://www.pexels.com/license/",
    "cropped": true
  },
  "lehenga": {
    "title": "Ghagra ensemble from India, 20th century, Honolulu Museum of Art",
    "credit": "Hiart",
    "source": "https://commons.wikimedia.org/wiki/File:Ghagra_ensemble_from_India,_20th_century,_Honolulu_Museum_of_Art.JPG",
    "license": "CC0",
    "licenseUrl": "https://creativecommons.org/publicdomain/zero/1.0/deed.en",
    "cropped": false
  },
  "palazzo": {
    "title": "Artinstitportland2009palazzo",
    "credit": "Art Institute of Portland",
    "source": "https://commons.wikimedia.org/wiki/File:Artinstitportland2009palazzo.jpg",
    "license": "CC BY 2.0",
    "licenseUrl": "https://creativecommons.org/licenses/by/2.0",
    "cropped": true
  },
  "pant": {
    "title": "Trousers (AM 740761-1)",
    "credit": "Auckland War Memorial Museum",
    "source": "https://commons.wikimedia.org/wiki/File:Trousers_(AM_740761-1).jpg",
    "license": "CC BY 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by/4.0",
    "cropped": false
  },
  "petticoat": {
    "title": "Petticoat (AM 1967.175-1)",
    "credit": "Auckland War Memorial Museum",
    "source": "https://commons.wikimedia.org/wiki/File:Petticoat_(AM_1967.175-1).jpg",
    "license": "CC BY 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by/4.0",
    "cropped": false
  },
  "pyjama": {
    "title": "Pyjamas (AM 1979.59-7)",
    "credit": "Auckland War Memorial Museum",
    "source": "https://commons.wikimedia.org/wiki/File:Pyjamas_(AM_1979.59-7).jpg",
    "license": "CC BY 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by/4.0",
    "cropped": false
  },
  "safari": {
    "title": "Teba Burgos",
    "credit": "CBurgosC1906",
    "source": "https://commons.wikimedia.org/wiki/File:Teba_Burgos.jpg",
    "license": "CC0",
    "licenseUrl": "https://creativecommons.org/publicdomain/zero/1.0/deed.en",
    "cropped": false
  },
  "salwar": {
    "title": "“Salwar”: Woman’s Trousers, 1925.514",
    "credit": "Cleveland Museum of Art · Purchase from the J. H. Wade Fund",
    "source": "https://www.clevelandart.org/art/1925.514",
    "license": "CC0",
    "licenseUrl": "https://creativecommons.org/publicdomain/zero/1.0/",
    "cropped": false
  },
  "sherwani": {
    "title": "Sherwani pattern in Hyderabad",
    "credit": "JK Werner",
    "source": "https://commons.wikimedia.org/wiki/File:Sherwani_pattern_in_Hyderabad.jpg",
    "license": "CC BY 2.0",
    "licenseUrl": "https://creativecommons.org/licenses/by/2.0",
    "cropped": false
  },
  "shirt": {
    "title": "Shirt, dress (AM 1967.118-2)",
    "credit": "Auckland War Memorial Museum",
    "source": "https://commons.wikimedia.org/wiki/File:Shirt,_dress_(AM_1967.118-2).jpg",
    "license": "CC BY 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by/4.0",
    "cropped": false
  },
  "suit": {
    "title": "Man in black suit blazer",
    "credit": "cottonbro studio",
    "source": "https://www.pexels.com/photo/man-in-black-suit-blazer-9210389/",
    "license": "Pexels",
    "licenseUrl": "https://www.pexels.com/license/",
    "cropped": true
  },
  "waistcoat": {
    "title": "Man in nehru jacket",
    "credit": "Umar Creations",
    "source": "https://www.pexels.com/photo/man-in-nehru-jacket-5975299/",
    "license": "Pexels",
    "licenseUrl": "https://www.pexels.com/license/",
    "cropped": true
  }
};
