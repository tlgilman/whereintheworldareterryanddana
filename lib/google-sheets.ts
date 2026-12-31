import { GoogleSpreadsheet, GoogleSpreadsheetWorksheet } from 'google-spreadsheet';
import { JWT } from 'google-auth-library';
import { TravelData } from '@/app/types/Travel-data';
import { Photo } from '@/app/types/Photo';
import { readVisitorRow, type VisitorData } from '@/lib/visitor-rules';
import { readHike, type Hike } from '@/lib/hikes';

export type { VisitorData };

// Config variables
const SPREADSHEET_ID = process.env.GOOGLE_SHEET_ID;
const SHEET_ID = process.env.GOOGLE_SHEET_TAB_ID || '0';
const CLIENT_EMAIL = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
const PRIVATE_KEY = process.env.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, '\n');

const serviceAccountAuth = new JWT({
  email: CLIENT_EMAIL,
  key: PRIVATE_KEY,
  scopes: [
    'https://www.googleapis.com/auth/spreadsheets',
  ],
});

// Cache structures for rate-limit & quota optimization
let cachedDoc: GoogleSpreadsheet | null = null;
let lastDocLoadTime = 0;
let docLoad: Promise<GoogleSpreadsheet> | null = null;
const DOC_CACHE_TTL = 30 * 1000; // 30 seconds

interface DataCache<T> {
  data: T;
  timestamp: number;
}

let travelDataCache: DataCache<TravelData[]> | null = null;
let photosCache: DataCache<Photo[]> | null = null;
let albumsCache: DataCache<AlbumData[]> | null = null;
const DATA_CACHE_TTL = 15 * 1000; // 15 seconds memory cache

export const invalidatePhotosCache = () => {
  photosCache = null;
};

export const invalidateAlbumsCache = () => {
  albumsCache = null;
};

export const invalidateTravelDataCache = () => {
  travelDataCache = null;
};

// Retry helper for handling Google API rate-limit / 429 Quota Exceeded
async function withRetry<T>(fn: () => Promise<T>, maxRetries = 3, initialDelay = 1500): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (err: unknown) {
      attempt++;
      const isQuotaError =
        err instanceof Error &&
        (err.message.includes('429') ||
          err.message.includes('Quota exceeded') ||
          err.message.includes('Read requests'));

      if (isQuotaError && attempt <= maxRetries) {
        const delay = initialDelay * Math.pow(2, attempt - 1);
        console.warn(`Google Sheets 429 Quota limit hit. Retrying attempt ${attempt}/${maxRetries} in ${delay}ms...`);
        await new Promise((res) => setTimeout(res, delay));
      } else {
        throw err;
      }
    }
  }
}

export const getDoc = async (): Promise<GoogleSpreadsheet> => {
  const missingVars = [];
  if (!SPREADSHEET_ID) missingVars.push('GOOGLE_SHEET_ID');
  if (!CLIENT_EMAIL) missingVars.push('GOOGLE_SERVICE_ACCOUNT_EMAIL');
  if (!PRIVATE_KEY) missingVars.push('GOOGLE_PRIVATE_KEY');

  if (missingVars.length > 0) {
    throw new Error(`Google Sheets credentials are missing: ${missingVars.join(', ')}`);
  }

  const now = Date.now();
  if (cachedDoc && now - lastDocLoadTime < DOC_CACHE_TTL) {
    return cachedDoc;
  }

  // Photos and albums are read together. One loadInfo is enough for both.
  if (!docLoad) {
    docLoad = withRetry(async () => {
      const doc = new GoogleSpreadsheet(SPREADSHEET_ID as string, serviceAccountAuth);
      await doc.loadInfo();
      cachedDoc = doc;
      lastDocLoadTime = Date.now();
      return doc;
    }).finally(() => {
      docLoad = null;
    });
  }
  return docLoad;
};

export const fetchTravelData = async (): Promise<TravelData[]> => {
  const now = Date.now();
  if (travelDataCache && now - travelDataCache.timestamp < DATA_CACHE_TTL) {
    return travelDataCache.data;
  }

  return withRetry(async () => {
    const doc = await getDoc();
    const sheet = doc.sheetsById[parseInt(SHEET_ID)];
    if (!sheet) {
      throw new Error(`Sheet with ID ${SHEET_ID} not found.`);
    }

    const rows = await sheet.getRows();

    const parseBoolean = (value: string | undefined): boolean => {
      if (!value) return false;
      const v = value.toLowerCase().trim();
      return v === 'true' || v === 'yes' || v === '1' || v === 'y' || v === 't';
    };

    const data: TravelData[] = rows.map((row) => ({
      location: row.get('location'),
      country: row.get('country'),
      travelTimeToHere: row.get('travelTimeToHere'),
      timeZone: row.get('timeZone'),
      arrivalDate: row.get('arrivalDate'),
      departureDate: row.get('departureDate'),
      daysAtPlace: parseInt(row.get('daysAtPlace') || '0'),
      residing: parseBoolean(row.get('residing')),
      booked: parseBoolean(row.get('booked')),
      vacationStart: row.get('vacationStart'),
      vacationEnd: row.get('vacationEnd'),
      note: row.get('note') || '',
      coordinates: {
        lat: parseFloat(row.get('lat')),
        lon: parseFloat(row.get('lon')),
      },
    }));

    travelDataCache = { data, timestamp: Date.now() };
    return data;
  });
};

export const addTrip = async (trip: TravelData) => {
  return withRetry(async () => {
    const doc = await getDoc();
    const sheet = doc.sheetsById[parseInt(SHEET_ID)];

    // Raw, so a value that starts with "=" stays text instead of becoming a formula. Nothing calls this yet
    // (POST /api/travel-data is a stub), but it should write like every other function here when something does.
    await sheet.addRow(
      {
        location: trip.location,
        country: trip.country,
        travelTimeToHere: trip.travelTimeToHere,
        timeZone: trip.timeZone,
        arrivalDate: trip.arrivalDate,
        departureDate: trip.departureDate,
        daysAtPlace: trip.daysAtPlace,
        residing: trip.residing,
        booked: trip.booked,
        vacationStart: trip.vacationStart ?? '',
        vacationEnd: trip.vacationEnd ?? '',
        lat: trip.coordinates?.lat ?? 0,
        lon: trip.coordinates?.lon ?? 0,
      },
      { raw: true },
    );

    invalidateTravelDataCache();
  });
};

const VISITOR_HEADERS = ['timestamp', 'ip', 'device', 'city', 'state', 'country', 'isp', 'path', 'referrer', 'userAgent'];
// google-spreadsheet v5 throws from `headerValues` until the header row has been loaded.
const headerRowLoaded = (sheet: GoogleSpreadsheetWorksheet) => {
  try {
    return sheet.headerValues.length > 0;
  } catch {
    return false;
  }
};

// What loadHeaderRow throws when a tab's first row is empty.
const isEmptyHeaderRowError = (e: unknown) =>
  e instanceof Error && /No values in the header row|All your header cells are blank/.test(e.message);

// Writes `defaultHeaders` only when a tab's first row is empty, or lacks `requiredHeader` (a column added later).
// Any other error is passed on, so a failed read can never overwrite the header row.
const ensureSheetHeaders = async (sheet: GoogleSpreadsheetWorksheet, defaultHeaders: string[], requiredHeader?: string) => {
  if (!headerRowLoaded(sheet)) {
    try {
      await sheet.loadHeaderRow();
    } catch (e) {
      if (!isEmptyHeaderRowError(e)) throw e;
      await sheet.setHeaderRow(defaultHeaders);
      return;
    }
  }
  if (requiredHeader && !sheet.headerValues.includes(requiredHeader)) {
    await sheet.setHeaderRow(defaultHeaders);
  }
};

export const trackVisit = async (data: VisitorData) => {
  return withRetry(async () => {
    const doc = await getDoc();

    let sheet = doc.sheetsByTitle['Visitors'];

    if (!sheet) {
      sheet = await doc.addSheet({ title: 'Visitors' });
      await sheet.setHeaderRow(VISITOR_HEADERS);
    } else {
      await ensureSheetHeaders(sheet, VISITOR_HEADERS, 'state');
    }

    // Written as plain text (raw), so a value that starts with "=" stays text instead of becoming a formula.
    await sheet.addRow(
      {
        timestamp: new Date().toISOString(),
        ip: data.ip,
        device: data.device || '',
        city: data.city || '',
        state: data.state || '',
        country: data.country || '',
        isp: data.isp || '',
        path: data.path || '/',
        referrer: data.referrer || '',
        userAgent: data.userAgent || '',
      },
      { raw: true },
    );
  });
};

export const getVisitors = async (): Promise<VisitorData[]> => {
  return withRetry(async () => {
    const doc = await getDoc();
    const sheet = doc.sheetsByTitle['Visitors'];
    if (!sheet) return [];

    await ensureSheetHeaders(sheet, VISITOR_HEADERS, 'state');

    const rows = await sheet.getRows();
    return rows.map((row) => readVisitorRow((column) => row.get(column))).reverse();
  });
};

export const getPhotos = async (): Promise<Photo[]> => {
  const now = Date.now();
  if (photosCache && now - photosCache.timestamp < DATA_CACHE_TTL) {
    return photosCache.data;
  }

  return withRetry(async () => {
    const doc = await getDoc();
    let sheet = doc.sheetsByTitle['Photos'];
    const photoHeaders = ['id', 'location', 'country', 'url', 'source', 'caption', 'uploadedBy', 'uploadedAt'];

    if (!sheet) {
      sheet = await doc.addSheet({ title: 'Photos' });
      await sheet.setHeaderRow(photoHeaders);
      photosCache = { data: [], timestamp: Date.now() };
      return [];
    } else {
      await ensureSheetHeaders(sheet, photoHeaders);
    }

    const rows = await sheet.getRows();
    const data: Photo[] = rows.map(row => ({
      id: row.get('id'),
      location: row.get('location'),
      country: row.get('country'),
      url: row.get('url'),
      source: (row.get('source') as Photo['source']) || 'file_upload',
      caption: row.get('caption') || '',
      uploadedBy: row.get('uploadedBy') || '',
      uploadedAt: row.get('uploadedAt') || '',
    })).reverse();

    photosCache = { data, timestamp: Date.now() };
    return data;
  });
};

export const addPhoto = async (photo: Omit<Photo, 'id' | 'uploadedAt'> & { id?: string; uploadedAt?: string }): Promise<Photo> => {
  return withRetry(async () => {
    const doc = await getDoc();
    let sheet = doc.sheetsByTitle['Photos'];
    const photoHeaders = ['id', 'location', 'country', 'url', 'source', 'caption', 'uploadedBy', 'uploadedAt'];

    if (!sheet) {
      sheet = await doc.addSheet({ title: 'Photos' });
      await sheet.setHeaderRow(photoHeaders);
    } else {
      await ensureSheetHeaders(sheet, photoHeaders);
    }

    const timestamp = new Date().toISOString();
    const newPhoto: Photo = {
      id: photo.id || `photo_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      location: photo.location,
      country: photo.country,
      url: photo.url,
      source: photo.source || 'file_upload',
      caption: photo.caption || '',
      uploadedBy: photo.uploadedBy,
      uploadedAt: photo.uploadedAt || timestamp,
    };

    // Raw, so a value that starts with "=" stays text instead of becoming a formula.
    await sheet.addRow(
      {
        id: newPhoto.id,
        location: newPhoto.location,
        country: newPhoto.country,
        url: newPhoto.url,
        source: newPhoto.source,
        caption: newPhoto.caption || '',
        uploadedBy: newPhoto.uploadedBy,
        uploadedAt: newPhoto.uploadedAt,
      },
      { raw: true },
    );

    invalidatePhotosCache();
    return newPhoto;
  });
};

export const deletePhoto = async (id: string): Promise<boolean> => {
  return withRetry(async () => {
    const doc = await getDoc();
    const sheet = doc.sheetsByTitle['Photos'];
    if (!sheet) return false;

    const rows = await sheet.getRows();
    const row = rows.find(r => r.get('id') === id);

    if (row) {
      await row.delete();
      invalidatePhotosCache();
      return true;
    }
    return false;
  });
};

export interface AlbumData {
  id: string;
  location: string;
  country: string;
  albumUrl: string;
  title: string;
  photoCount: number;
  lastSyncedAt?: string;
  createdBy?: string;
  createdAt?: string;
}

/** Read the Photos and Albums tabs together, after one spreadsheet load. */
export const getPhotosAndAlbums = async (): Promise<{ photos: Photo[]; albums: AlbumData[] }> => {
  const [photos, albums] = await Promise.all([getPhotos(), getAlbums()]);
  return { photos, albums };
};

export const getAlbums = async (): Promise<AlbumData[]> => {
  const now = Date.now();
  if (albumsCache && now - albumsCache.timestamp < DATA_CACHE_TTL) {
    return albumsCache.data;
  }

  return withRetry(async () => {
    const doc = await getDoc();
    let sheet = doc.sheetsByTitle['Albums'];
    const albumHeaders = ['id', 'location', 'country', 'albumUrl', 'title', 'photoCount', 'lastSyncedAt', 'createdBy', 'createdAt'];

    if (!sheet) {
      sheet = await doc.addSheet({ title: 'Albums' });
      await sheet.setHeaderRow(albumHeaders);
      albumsCache = { data: [], timestamp: Date.now() };
      return [];
    } else {
      await ensureSheetHeaders(sheet, albumHeaders);
    }

    const rows = await sheet.getRows();
    const data: AlbumData[] = rows.map(row => ({
      id: row.get('id'),
      location: row.get('location'),
      country: row.get('country'),
      albumUrl: row.get('albumUrl'),
      title: row.get('title') || 'Google Photos Album',
      photoCount: parseInt(row.get('photoCount') || '0', 10),
      lastSyncedAt: row.get('lastSyncedAt'),
      createdBy: row.get('createdBy'),
      createdAt: row.get('createdAt'),
    })).reverse();

    albumsCache = { data, timestamp: Date.now() };
    return data;
  });
};

export const addAlbum = async (album: Omit<AlbumData, 'id' | 'createdAt'>): Promise<AlbumData> => {
  return withRetry(async () => {
    const doc = await getDoc();
    let sheet = doc.sheetsByTitle['Albums'];
    const albumHeaders = ['id', 'location', 'country', 'albumUrl', 'title', 'photoCount', 'lastSyncedAt', 'createdBy', 'createdAt'];

    if (!sheet) {
      sheet = await doc.addSheet({ title: 'Albums' });
      await sheet.setHeaderRow(albumHeaders);
    } else {
      await ensureSheetHeaders(sheet, albumHeaders);
    }

    const timestamp = new Date().toISOString();
    const newAlbum: AlbumData = {
      id: `album_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      ...album,
      createdAt: timestamp,
      lastSyncedAt: timestamp,
    };

    // Raw, so a value that starts with "=" stays text instead of becoming a formula. That
    // matters most for the title: it comes from the shared album's own page, not from anyone signed in here.
    await sheet.addRow(
      {
        id: newAlbum.id,
        location: newAlbum.location,
        country: newAlbum.country,
        albumUrl: newAlbum.albumUrl,
        title: newAlbum.title,
        photoCount: newAlbum.photoCount,
        lastSyncedAt: newAlbum.lastSyncedAt || timestamp,
        createdBy: newAlbum.createdBy || '',
        createdAt: newAlbum.createdAt || timestamp,
      },
      { raw: true },
    );

    invalidateAlbumsCache();
    return newAlbum;
  });
};

// Hikes are edited in the sheet. A missing tab is an empty list: this read never creates the tab.
export const getHikes = async (): Promise<{ hikes: Hike[]; present: boolean }> => {
  return withRetry(async () => {
    const doc = await getDoc();
    const sheet = doc.sheetsByTitle['Hikes'];
    if (!sheet) return { hikes: [], present: false };
    await sheet.loadHeaderRow();
    const rows = await sheet.getRows();
    const hikes = rows
      .map((row) => readHike((column) => row.get(column)))
      .filter((hike): hike is Hike => hike !== null && hike.name !== '' && hike.stop !== '');
    return { hikes, present: true };
  });
};

export const HIKE_REQUEST_HEADERS = [
  'id',
  'createdAt',
  'email',
  'name',
  'arrival',
  'departure',
  'hikeIds',
  'partySize',
  'note',
] as const;

export type HikeRequest = {
  id: string;
  createdAt: string;
  email: string;
  name: string;
  arrival: string;
  departure: string;
  hikeIds: string;
  partySize: string;
  note: string;
};

export const addHikeRequest = async (request: Omit<HikeRequest, 'id' | 'createdAt'>): Promise<HikeRequest> => {
  return withRetry(async () => {
    const doc = await getDoc();
    let sheet = doc.sheetsByTitle['HikeRequests'];
    if (!sheet) {
      sheet = await doc.addSheet({ title: 'HikeRequests' });
      await sheet.setHeaderRow([...HIKE_REQUEST_HEADERS]);
    } else {
      await ensureSheetHeaders(sheet, [...HIKE_REQUEST_HEADERS]);
    }
    const saved: HikeRequest = {
      id: `hike_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      createdAt: new Date().toISOString(),
      ...request,
    };
    // Raw, so a note that starts with "=" stays text instead of becoming a formula.
    await sheet.addRow(saved, { raw: true });
    return saved;
  });
};

export const getHikeRequests = async (): Promise<HikeRequest[]> => {
  return withRetry(async () => {
    const doc = await getDoc();
    const sheet = doc.sheetsByTitle['HikeRequests'];
    if (!sheet) return [];
    await ensureSheetHeaders(sheet, [...HIKE_REQUEST_HEADERS]);
    const rows = await sheet.getRows();
    return rows.map((row) => ({
      id: String(row.get('id') || ''),
      createdAt: String(row.get('createdAt') || ''),
      email: String(row.get('email') || ''),
      name: String(row.get('name') || ''),
      arrival: String(row.get('arrival') || ''),
      departure: String(row.get('departure') || ''),
      hikeIds: String(row.get('hikeIds') || ''),
      partySize: String(row.get('partySize') || ''),
      note: String(row.get('note') || ''),
    })).reverse();
  });
};

export const deleteAlbum = async (id: string): Promise<boolean> => {
  return withRetry(async () => {
    const doc = await getDoc();
    const sheet = doc.sheetsByTitle['Albums'];
    if (!sheet) return false;

    const rows = await sheet.getRows();
    const row = rows.find(r => r.get('id') === id);

    if (row) {
      await row.delete();
      invalidateAlbumsCache();
      return true;
    }
    return false;
  });
};
