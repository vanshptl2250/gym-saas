import { DEFAULT_COUNTRY_CODE } from './phone.ts';

export const DEFAULT_COUNTRY_NAME = 'India';

export interface CountryLocationCatalog {
  name: string;
  dialCode: string;
  states: Readonly<Record<string, readonly string[]>>;
}

const LOCATION_CATALOG: readonly CountryLocationCatalog[] = [
  {
    name: 'India',
    dialCode: '+91',
    states: {
      'Andhra Pradesh': [
        'Visakhapatnam',
        'Vijayawada',
        'Guntur',
        'Nellore',
        'Kurnool',
        'Rajahmundry',
        'Tirupati',
        'Kakinada',
        'Anantapur',
        'Kadapa',
      ],
      'Arunachal Pradesh': ['Itanagar', 'Naharlagun', 'Pasighat', 'Tawang', 'Ziro'],
      Assam: ['Guwahati', 'Silchar', 'Dibrugarh', 'Jorhat', 'Nagaon', 'Tinsukia', 'Tezpur'],
      Bihar: ['Patna', 'Gaya', 'Bhagalpur', 'Muzaffarpur', 'Darbhanga', 'Purnia', 'Arrah', 'Begusarai'],
      Chandigarh: ['Chandigarh'],
      Chhattisgarh: ['Raipur', 'Bhilai', 'Bilaspur', 'Korba', 'Durg', 'Rajnandgaon', 'Jagdalpur'],
      'Dadra and Nagar Haveli and Daman and Diu': ['Silvassa', 'Daman', 'Diu'],
      Delhi: ['New Delhi', 'South Delhi', 'North Delhi', 'Dwarka', 'Rohini', 'Janakpuri', 'Saket', 'Laxmi Nagar'],
      Goa: ['Panaji', 'Margao', 'Vasco da Gama', 'Mapusa', 'Ponda', 'Porvorim'],
      Gujarat: [
        'Surat',
        'Ahmedabad',
        'Vadodara',
        'Rajkot',
        'Gandhinagar',
        'Bhavnagar',
        'Jamnagar',
        'Junagadh',
        'Anand',
        'Navsari',
        'Valsad',
        'Bharuch',
        'Vapi',
        'Morbi',
        'Mehsana',
        'Nadiad',
        'Porbandar',
        'Surendranagar',
        'Bhuj',
        'Gandhidham',
      ],
      Haryana: ['Gurugram', 'Faridabad', 'Panipat', 'Ambala', 'Karnal', 'Hisar', 'Rohtak', 'Sonipat', 'Panchkula'],
      'Himachal Pradesh': ['Shimla', 'Dharamshala', 'Solan', 'Mandi', 'Kullu', 'Hamirpur', 'Una'],
      'Jammu and Kashmir': ['Srinagar', 'Jammu', 'Anantnag', 'Baramulla', 'Udhampur'],
      Jharkhand: ['Ranchi', 'Jamshedpur', 'Dhanbad', 'Bokaro', 'Hazaribagh', 'Deoghar'],
      Karnataka: [
        'Bengaluru',
        'Mysuru',
        'Hubballi',
        'Dharwad',
        'Mangaluru',
        'Belagavi',
        'Kalaburagi',
        'Davanagere',
        'Ballari',
        'Shivamogga',
        'Tumakuru',
        'Udupi',
      ],
      Kerala: [
        'Kochi',
        'Thiruvananthapuram',
        'Kozhikode',
        'Thrissur',
        'Kollam',
        'Kannur',
        'Alappuzha',
        'Palakkad',
        'Kottayam',
      ],
      Ladakh: ['Leh', 'Kargil'],
      Lakshadweep: ['Kavaratti', 'Agatti'],
      'Madhya Pradesh': ['Indore', 'Bhopal', 'Jabalpur', 'Gwalior', 'Ujjain', 'Sagar', 'Dewas', 'Satna', 'Rewa'],
      Maharashtra: [
        'Mumbai',
        'Pune',
        'Nagpur',
        'Nashik',
        'Thane',
        'Navi Mumbai',
        'Chhatrapati Sambhajinagar',
        'Solapur',
        'Kolhapur',
        'Amravati',
        'Sangli',
        'Jalgaon',
        'Akola',
        'Satara',
      ],
      Manipur: ['Imphal', 'Thoubal', 'Bishnupur'],
      Meghalaya: ['Shillong', 'Tura', 'Jowai'],
      Mizoram: ['Aizawl', 'Lunglei', 'Champhai'],
      Nagaland: ['Kohima', 'Dimapur', 'Mokokchung'],
      Odisha: ['Bhubaneswar', 'Cuttack', 'Rourkela', 'Berhampur', 'Sambalpur', 'Puri', 'Balasore'],
      Puducherry: ['Puducherry', 'Karaikal', 'Yanam', 'Mahe'],
      Punjab: ['Ludhiana', 'Amritsar', 'Jalandhar', 'Patiala', 'Bathinda', 'Mohali', 'Hoshiarpur', 'Pathankot'],
      Rajasthan: [
        'Jaipur',
        'Jodhpur',
        'Udaipur',
        'Kota',
        'Ajmer',
        'Bikaner',
        'Alwar',
        'Bhilwara',
        'Sikar',
        'Bharatpur',
      ],
      Sikkim: ['Gangtok', 'Namchi', 'Gyalshing'],
      'Tamil Nadu': [
        'Chennai',
        'Coimbatore',
        'Madurai',
        'Tiruchirappalli',
        'Salem',
        'Tirunelveli',
        'Erode',
        'Vellore',
        'Thoothukudi',
        'Thanjavur',
        'Hosur',
      ],
      Telangana: ['Hyderabad', 'Warangal', 'Nizamabad', 'Karimnagar', 'Khammam', 'Secunderabad'],
      Tripura: ['Agartala', 'Udaipur', 'Dharmanagar'],
      'Uttar Pradesh': [
        'Lucknow',
        'Kanpur',
        'Noida',
        'Greater Noida',
        'Ghaziabad',
        'Agra',
        'Varanasi',
        'Prayagraj',
        'Meerut',
        'Bareilly',
        'Aligarh',
        'Moradabad',
        'Gorakhpur',
      ],
      Uttarakhand: ['Dehradun', 'Haridwar', 'Roorkee', 'Haldwani', 'Rishikesh', 'Nainital'],
      'West Bengal': [
        'Kolkata',
        'Howrah',
        'Siliguri',
        'Durgapur',
        'Asansol',
        'Salt Lake',
        'Kharagpur',
        'Bardhaman',
      ],
      'Andaman and Nicobar Islands': ['Port Blair', 'Diglipur'],
    },
  },
  {
    name: 'United States',
    dialCode: '+1',
    states: {
      California: ['Los Angeles', 'San Francisco', 'San Diego', 'San Jose', 'Sacramento'],
      Florida: ['Miami', 'Orlando', 'Tampa', 'Jacksonville'],
      Illinois: ['Chicago', 'Naperville', 'Aurora'],
      'New Jersey': ['Newark', 'Jersey City', 'Edison'],
      'New York': ['New York City', 'Buffalo', 'Rochester', 'Albany'],
      Texas: ['Austin', 'Dallas', 'Houston', 'San Antonio'],
      Washington: ['Seattle', 'Bellevue', 'Tacoma'],
    },
  },
  {
    name: 'Canada',
    dialCode: '+1',
    states: {
      Alberta: ['Calgary', 'Edmonton'],
      'British Columbia': ['Vancouver', 'Victoria', 'Surrey'],
      Ontario: ['Toronto', 'Ottawa', 'Mississauga', 'Brampton'],
      Quebec: ['Montreal', 'Quebec City', 'Laval'],
    },
  },
  {
    name: 'United Kingdom',
    dialCode: '+44',
    states: {
      England: ['London', 'Manchester', 'Birmingham', 'Leeds', 'Bristol', 'Liverpool'],
      'Northern Ireland': ['Belfast', 'Derry'],
      Scotland: ['Edinburgh', 'Glasgow', 'Aberdeen'],
      Wales: ['Cardiff', 'Swansea', 'Newport'],
    },
  },
  {
    name: 'United Arab Emirates',
    dialCode: '+971',
    states: {
      'Abu Dhabi': ['Abu Dhabi', 'Al Ain'],
      Ajman: ['Ajman'],
      Dubai: ['Dubai', 'Jumeirah', 'Deira', 'Business Bay'],
      Fujairah: ['Fujairah'],
      'Ras Al Khaimah': ['Ras Al Khaimah'],
      Sharjah: ['Sharjah'],
      'Umm Al Quwain': ['Umm Al Quwain'],
    },
  },
  {
    name: 'Australia',
    dialCode: '+61',
    states: {
      'New South Wales': ['Sydney', 'Newcastle', 'Parramatta'],
      Queensland: ['Brisbane', 'Gold Coast', 'Sunshine Coast'],
      'South Australia': ['Adelaide'],
      Victoria: ['Melbourne', 'Geelong'],
      'Western Australia': ['Perth'],
    },
  },
  {
    name: 'Singapore',
    dialCode: '+65',
    states: {
      'Central Region': ['Downtown Core', 'Orchard', 'Novena', 'Bishan'],
      'East Region': ['Tampines', 'Bedok', 'Pasir Ris'],
      'North Region': ['Woodlands', 'Yishun'],
      'West Region': ['Jurong East', 'Clementi'],
    },
  },
  {
    name: 'Saudi Arabia',
    dialCode: '+966',
    states: {
      'Eastern Province': ['Dammam', 'Khobar', 'Dhahran'],
      Makkah: ['Jeddah', 'Makkah', 'Taif'],
      Madinah: ['Madinah'],
      Riyadh: ['Riyadh'],
    },
  },
  {
    name: 'Germany',
    dialCode: '+49',
    states: {
      'Baden-Württemberg': ['Stuttgart', 'Karlsruhe', 'Mannheim'],
      Bavaria: ['Munich', 'Nuremberg', 'Augsburg'],
      Berlin: ['Berlin'],
      Hamburg: ['Hamburg'],
      Hesse: ['Frankfurt', 'Wiesbaden'],
      'North Rhine-Westphalia': ['Cologne', 'Dusseldorf', 'Dortmund'],
    },
  },
  {
    name: 'France',
    dialCode: '+33',
    states: {
      'Auvergne-Rhone-Alpes': ['Lyon', 'Grenoble'],
      'Ile-de-France': ['Paris', 'Boulogne-Billancourt'],
      Occitanie: ['Toulouse', 'Montpellier'],
      "Provence-Alpes-Cote d'Azur": ['Marseille', 'Nice'],
    },
  },
  {
    name: 'Japan',
    dialCode: '+81',
    states: {
      Aichi: ['Nagoya'],
      Fukuoka: ['Fukuoka'],
      Kanagawa: ['Yokohama', 'Kawasaki'],
      Kyoto: ['Kyoto'],
      Osaka: ['Osaka'],
      Tokyo: ['Tokyo', 'Shibuya', 'Shinjuku'],
    },
  },
];

function findCountryEntry(countryName: string): CountryLocationCatalog | undefined {
  const normalized = countryName.trim().toLowerCase();
  if (!normalized) {
    return undefined;
  }
  return LOCATION_CATALOG.find((country) => country.name.toLowerCase() === normalized);
}

export function getCountryNames(): string[] {
  return LOCATION_CATALOG.map((country) => country.name);
}

export function findCountryMatch(rawCountry: string): string | null {
  return findCountryEntry(rawCountry)?.name ?? null;
}

export function getDialCodeForCountry(countryName: string): string {
  return findCountryEntry(countryName)?.dialCode ?? DEFAULT_COUNTRY_CODE;
}

export function getStatesForCountry(countryName: string): string[] {
  const entry = findCountryEntry(countryName);
  if (!entry) {
    return [];
  }
  const states = Object.keys(entry.states);
  if (entry.name === 'India') {
    return states.sort((a, b) => a.localeCompare(b));
  }
  return states;
}

export function findStateMatch(countryName: string, rawState: string): string | null {
  const normalized = rawState.trim().toLowerCase();
  if (!normalized) {
    return null;
  }
  const states = getStatesForCountry(countryName);
  return states.find((state) => state.toLowerCase() === normalized) ?? null;
}

export function getCitiesForState(countryName: string, stateName: string): string[] {
  const entry = findCountryEntry(countryName);
  const canonicalState = findStateMatch(countryName, stateName);
  if (!entry || !canonicalState) {
    return [];
  }
  return [...(entry.states[canonicalState] ?? [])];
}

export function formatGymLocation(
  city: string,
  state: string,
  country: string = DEFAULT_COUNTRY_NAME,
): string {
  const cleanCity = city.trim();
  const cleanState = state.trim();
  const cleanCountry = findCountryMatch(country) ?? country.trim();

  if (!cleanCity && !cleanState) {
    return '';
  }

  if (!cleanCountry || cleanCountry === DEFAULT_COUNTRY_NAME) {
    return [cleanCity, cleanState].filter(Boolean).join(', ');
  }

  return [cleanCity, cleanState, cleanCountry].filter(Boolean).join(', ');
}

function findStateForCity(countryName: string, rawCity: string): { state: string; city: string } | null {
  const normalized = rawCity.trim().toLowerCase();
  if (!normalized) {
    return null;
  }
  const entry = findCountryEntry(countryName);
  if (!entry) {
    return null;
  }
  for (const [stateName, cities] of Object.entries(entry.states)) {
    const matchedCity = cities.find((city) => city.toLowerCase() === normalized);
    if (matchedCity) {
      return { state: stateName, city: matchedCity };
    }
  }
  return null;
}

export function parseGymLocation(rawLocation: string | null | undefined): {
  country: string;
  state: string;
  city: string;
} {
  const trimmed = rawLocation?.trim() ?? '';
  if (!trimmed) {
    return { country: DEFAULT_COUNTRY_NAME, state: '', city: '' };
  }

  const parts = trimmed
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);

  if (parts.length >= 3) {
    const maybeCountry = findCountryMatch(parts[parts.length - 1]);
    if (maybeCountry) {
      const stateCandidate = parts[parts.length - 2];
      const cityCandidate = parts.slice(0, -2).join(', ');
      return {
        country: maybeCountry,
        state: findStateMatch(maybeCountry, stateCandidate) ?? stateCandidate,
        city: cityCandidate,
      };
    }
  }

  if (parts.length === 2) {
    const secondAsCountry = findCountryMatch(parts[1]);
    if (secondAsCountry) {
      const firstAsState = findStateMatch(secondAsCountry, parts[0]);
      if (firstAsState) {
        return { country: secondAsCountry, state: firstAsState, city: parts[0] };
      }
      const inferred = findStateForCity(secondAsCountry, parts[0]);
      return {
        country: secondAsCountry,
        state: inferred?.state ?? '',
        city: inferred?.city ?? parts[0],
      };
    }

    const defaultStateMatch = findStateMatch(DEFAULT_COUNTRY_NAME, parts[1]);
    if (defaultStateMatch) {
      return {
        country: DEFAULT_COUNTRY_NAME,
        state: defaultStateMatch,
        city: parts[0],
      };
    }

    for (const country of LOCATION_CATALOG) {
      const matchedState = findStateMatch(country.name, parts[1]);
      if (matchedState) {
        return {
          country: country.name,
          state: matchedState,
          city: parts[0],
        };
      }
    }

    return {
      country: DEFAULT_COUNTRY_NAME,
      state: parts[1],
      city: parts[0],
    };
  }

  if (parts.length === 1) {
    const onlyCountry = findCountryMatch(parts[0]);
    if (onlyCountry) {
      return { country: onlyCountry, state: '', city: '' };
    }
    const onlyIndiaState = findStateMatch(DEFAULT_COUNTRY_NAME, parts[0]);
    if (onlyIndiaState) {
      return { country: DEFAULT_COUNTRY_NAME, state: onlyIndiaState, city: '' };
    }
    const inferredIndiaCity = findStateForCity(DEFAULT_COUNTRY_NAME, parts[0]);
    if (inferredIndiaCity) {
      return {
        country: DEFAULT_COUNTRY_NAME,
        state: inferredIndiaCity.state,
        city: inferredIndiaCity.city,
      };
    }
    return { country: DEFAULT_COUNTRY_NAME, state: '', city: parts[0] };
  }

  return { country: DEFAULT_COUNTRY_NAME, state: '', city: '' };
}
