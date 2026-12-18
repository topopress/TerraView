// Authoritative US State Plane Coordinate System (SPCS) registry for all 50 US states + Puerto Rico
// Covers both NAD83 (SPCS83) and NAD27 (SPCS27 / Old Hawaiian) in Meters and US Survey Feet.
// Projection parameters sourced from the official EPSG registry.

export type StatePlaneDatum = 'NAD83' | 'NAD27';
export type StatePlaneUnit = 'm' | 'us-ft';

export interface StatePlaneZone {
  id: string;
  state: string;
  datum: StatePlaneDatum;
  zoneName: string;
  epsgM?: number;
  epsgFtUS?: number;
  baseProj4: string;
}

export const US_STATE_PLANE_ZONES: readonly StatePlaneZone[] = [
  {
    "id": "NAD83_26929",
    "state": "Alabama",
    "datum": "NAD83",
    "zoneName": "Alabama East",
    "epsgM": 26929,
    "baseProj4": "+proj=tmerc +lat_0=30.5 +lon_0=-85.8333333333333 +k=0.99996 +x_0=200000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs"
  },
  {
    "id": "NAD83_26930",
    "state": "Alabama",
    "datum": "NAD83",
    "zoneName": "Alabama West",
    "epsgM": 26930,
    "baseProj4": "+proj=tmerc +lat_0=30 +lon_0=-87.5 +k=0.999933333 +x_0=600000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs"
  },
  {
    "id": "NAD27_26729",
    "state": "Alabama",
    "datum": "NAD27",
    "zoneName": "Alabama East",
    "epsgFtUS": 26729,
    "baseProj4": "+proj=tmerc +lat_0=30.5 +lon_0=-85.8333333333333 +k=0.99996 +x_0=152400.30480061 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_26730",
    "state": "Alabama",
    "datum": "NAD27",
    "zoneName": "Alabama West",
    "epsgFtUS": 26730,
    "baseProj4": "+proj=tmerc +lat_0=30 +lon_0=-87.5 +k=0.999933333 +x_0=152400.30480061 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD83_26931",
    "state": "Alaska",
    "datum": "NAD83",
    "zoneName": "Alaska zone 1",
    "epsgM": 26931,
    "baseProj4": "+proj=omerc +no_uoff +lat_0=57 +lonc=-133.666666666667 +alpha=323.130102361111 +gamma=323.130102361111 +k=0.9999 +x_0=5000000 +y_0=-5000000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs"
  },
  {
    "id": "NAD83_26932",
    "state": "Alaska",
    "datum": "NAD83",
    "zoneName": "Alaska zone 2",
    "epsgM": 26932,
    "baseProj4": "+proj=tmerc +lat_0=54 +lon_0=-142 +k=0.9999 +x_0=500000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs"
  },
  {
    "id": "NAD83_26933",
    "state": "Alaska",
    "datum": "NAD83",
    "zoneName": "Alaska zone 3",
    "epsgM": 26933,
    "baseProj4": "+proj=tmerc +lat_0=54 +lon_0=-146 +k=0.9999 +x_0=500000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs"
  },
  {
    "id": "NAD83_26934",
    "state": "Alaska",
    "datum": "NAD83",
    "zoneName": "Alaska zone 4",
    "epsgM": 26934,
    "baseProj4": "+proj=tmerc +lat_0=54 +lon_0=-150 +k=0.9999 +x_0=500000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs"
  },
  {
    "id": "NAD83_26935",
    "state": "Alaska",
    "datum": "NAD83",
    "zoneName": "Alaska zone 5",
    "epsgM": 26935,
    "baseProj4": "+proj=tmerc +lat_0=54 +lon_0=-154 +k=0.9999 +x_0=500000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs"
  },
  {
    "id": "NAD83_26936",
    "state": "Alaska",
    "datum": "NAD83",
    "zoneName": "Alaska zone 6",
    "epsgM": 26936,
    "baseProj4": "+proj=tmerc +lat_0=54 +lon_0=-158 +k=0.9999 +x_0=500000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs"
  },
  {
    "id": "NAD83_26937",
    "state": "Alaska",
    "datum": "NAD83",
    "zoneName": "Alaska zone 7",
    "epsgM": 26937,
    "baseProj4": "+proj=tmerc +lat_0=54 +lon_0=-162 +k=0.9999 +x_0=500000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs"
  },
  {
    "id": "NAD83_26938",
    "state": "Alaska",
    "datum": "NAD83",
    "zoneName": "Alaska zone 8",
    "epsgM": 26938,
    "baseProj4": "+proj=tmerc +lat_0=54 +lon_0=-166 +k=0.9999 +x_0=500000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs"
  },
  {
    "id": "NAD83_26939",
    "state": "Alaska",
    "datum": "NAD83",
    "zoneName": "Alaska zone 9",
    "epsgM": 26939,
    "baseProj4": "+proj=tmerc +lat_0=54 +lon_0=-170 +k=0.9999 +x_0=500000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs"
  },
  {
    "id": "NAD83_26940",
    "state": "Alaska",
    "datum": "NAD83",
    "zoneName": "Alaska zone 10",
    "epsgM": 26940,
    "baseProj4": "+proj=lcc +lat_0=51 +lon_0=-176 +lat_1=53.8333333333333 +lat_2=51.8333333333333 +x_0=1000000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs"
  },
  {
    "id": "NAD27_26731",
    "state": "Alaska",
    "datum": "NAD27",
    "zoneName": "Alaska zone 1",
    "epsgFtUS": 26731,
    "baseProj4": "+proj=omerc +no_uoff +lat_0=57 +lonc=-133.666666666667 +alpha=323.130102361111 +gamma=323.130102361111 +k=0.9999 +x_0=5000000.001016 +y_0=-5000000.001016 +ellps=clrk66 +towgs84=-5,135,172 +no_defs"
  },
  {
    "id": "NAD27_26732",
    "state": "Alaska",
    "datum": "NAD27",
    "zoneName": "Alaska zone 2",
    "epsgFtUS": 26732,
    "baseProj4": "+proj=tmerc +lat_0=54 +lon_0=-142 +k=0.9999 +x_0=152400.30480061 +y_0=0 +ellps=clrk66 +towgs84=-5,135,172 +no_defs"
  },
  {
    "id": "NAD27_26733",
    "state": "Alaska",
    "datum": "NAD27",
    "zoneName": "Alaska zone 3",
    "epsgFtUS": 26733,
    "baseProj4": "+proj=tmerc +lat_0=54 +lon_0=-146 +k=0.9999 +x_0=152400.30480061 +y_0=0 +ellps=clrk66 +towgs84=-5,135,172 +no_defs"
  },
  {
    "id": "NAD27_26734",
    "state": "Alaska",
    "datum": "NAD27",
    "zoneName": "Alaska zone 4",
    "epsgFtUS": 26734,
    "baseProj4": "+proj=tmerc +lat_0=54 +lon_0=-150 +k=0.9999 +x_0=152400.30480061 +y_0=0 +ellps=clrk66 +towgs84=-5,135,172 +no_defs"
  },
  {
    "id": "NAD27_26735",
    "state": "Alaska",
    "datum": "NAD27",
    "zoneName": "Alaska zone 5",
    "epsgFtUS": 26735,
    "baseProj4": "+proj=tmerc +lat_0=54 +lon_0=-154 +k=0.9999 +x_0=152400.30480061 +y_0=0 +ellps=clrk66 +towgs84=-5,135,172 +no_defs"
  },
  {
    "id": "NAD27_26736",
    "state": "Alaska",
    "datum": "NAD27",
    "zoneName": "Alaska zone 6",
    "epsgFtUS": 26736,
    "baseProj4": "+proj=tmerc +lat_0=54 +lon_0=-158 +k=0.9999 +x_0=152400.30480061 +y_0=0 +ellps=clrk66 +towgs84=-5,135,172 +no_defs"
  },
  {
    "id": "NAD27_26737",
    "state": "Alaska",
    "datum": "NAD27",
    "zoneName": "Alaska zone 7",
    "epsgFtUS": 26737,
    "baseProj4": "+proj=tmerc +lat_0=54 +lon_0=-162 +k=0.9999 +x_0=213360.426720853 +y_0=0 +ellps=clrk66 +towgs84=-5,135,172 +no_defs"
  },
  {
    "id": "NAD27_26738",
    "state": "Alaska",
    "datum": "NAD27",
    "zoneName": "Alaska zone 8",
    "epsgFtUS": 26738,
    "baseProj4": "+proj=tmerc +lat_0=54 +lon_0=-166 +k=0.9999 +x_0=152400.30480061 +y_0=0 +ellps=clrk66 +towgs84=-5,135,172 +no_defs"
  },
  {
    "id": "NAD27_26739",
    "state": "Alaska",
    "datum": "NAD27",
    "zoneName": "Alaska zone 9",
    "epsgFtUS": 26739,
    "baseProj4": "+proj=tmerc +lat_0=54 +lon_0=-170 +k=0.9999 +x_0=182880.365760731 +y_0=0 +ellps=clrk66 +towgs84=-5,135,172 +no_defs"
  },
  {
    "id": "NAD27_26740",
    "state": "Alaska",
    "datum": "NAD27",
    "zoneName": "Alaska zone 10",
    "epsgFtUS": 26740,
    "baseProj4": "+proj=lcc +lat_0=51 +lon_0=-176 +lat_1=53.8333333333333 +lat_2=51.8333333333333 +x_0=914401.828803657 +y_0=0 +ellps=clrk66 +towgs84=-5,135,172 +no_defs"
  },
  {
    "id": "NAD83_26949",
    "state": "Arizona",
    "datum": "NAD83",
    "zoneName": "Arizona Central",
    "epsgM": 26949,
    "baseProj4": "+proj=tmerc +lat_0=31 +lon_0=-111.916666666667 +k=0.9999 +x_0=213360 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs"
  },
  {
    "id": "NAD83_26948",
    "state": "Arizona",
    "datum": "NAD83",
    "zoneName": "Arizona East",
    "epsgM": 26948,
    "baseProj4": "+proj=tmerc +lat_0=31 +lon_0=-110.166666666667 +k=0.9999 +x_0=213360 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs"
  },
  {
    "id": "NAD83_26950",
    "state": "Arizona",
    "datum": "NAD83",
    "zoneName": "Arizona West",
    "epsgM": 26950,
    "baseProj4": "+proj=tmerc +lat_0=31 +lon_0=-113.75 +k=0.999933333 +x_0=213360 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs"
  },
  {
    "id": "NAD27_26749",
    "state": "Arizona",
    "datum": "NAD27",
    "zoneName": "Arizona Central",
    "epsgFtUS": 26749,
    "baseProj4": "+proj=tmerc +lat_0=31 +lon_0=-111.916666666667 +k=0.9999 +x_0=152400.30480061 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_26748",
    "state": "Arizona",
    "datum": "NAD27",
    "zoneName": "Arizona East",
    "epsgFtUS": 26748,
    "baseProj4": "+proj=tmerc +lat_0=31 +lon_0=-110.166666666667 +k=0.9999 +x_0=152400.30480061 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_26750",
    "state": "Arizona",
    "datum": "NAD27",
    "zoneName": "Arizona West",
    "epsgFtUS": 26750,
    "baseProj4": "+proj=tmerc +lat_0=31 +lon_0=-113.75 +k=0.999933333 +x_0=152400.30480061 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD83_26951",
    "state": "Arkansas",
    "datum": "NAD83",
    "zoneName": "Arkansas North",
    "epsgM": 26951,
    "baseProj4": "+proj=lcc +lat_0=34.3333333333333 +lon_0=-92 +lat_1=36.2333333333333 +lat_2=34.9333333333333 +x_0=400000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 3433
  },
  {
    "id": "NAD83_26952",
    "state": "Arkansas",
    "datum": "NAD83",
    "zoneName": "Arkansas South",
    "epsgM": 26952,
    "baseProj4": "+proj=lcc +lat_0=32.6666666666667 +lon_0=-92 +lat_1=34.7666666666667 +lat_2=33.3 +x_0=400000 +y_0=400000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 3434
  },
  {
    "id": "NAD27_26751",
    "state": "Arkansas",
    "datum": "NAD27",
    "zoneName": "Arkansas North",
    "epsgFtUS": 26751,
    "baseProj4": "+proj=lcc +lat_0=34.3333333333333 +lon_0=-92 +lat_1=36.2333333333333 +lat_2=34.9333333333333 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_26752",
    "state": "Arkansas",
    "datum": "NAD27",
    "zoneName": "Arkansas South",
    "epsgFtUS": 26752,
    "baseProj4": "+proj=lcc +lat_0=32.6666666666667 +lon_0=-92 +lat_1=34.7666666666667 +lat_2=33.3 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD83_26941",
    "state": "California",
    "datum": "NAD83",
    "zoneName": "California zone 1",
    "epsgM": 26941,
    "baseProj4": "+proj=lcc +lat_0=39.3333333333333 +lon_0=-122 +lat_1=41.6666666666667 +lat_2=40 +x_0=2000000 +y_0=500000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 2225
  },
  {
    "id": "NAD83_26942",
    "state": "California",
    "datum": "NAD83",
    "zoneName": "California zone 2",
    "epsgM": 26942,
    "baseProj4": "+proj=lcc +lat_0=37.6666666666667 +lon_0=-122 +lat_1=39.8333333333333 +lat_2=38.3333333333333 +x_0=2000000 +y_0=500000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 2226
  },
  {
    "id": "NAD83_26943",
    "state": "California",
    "datum": "NAD83",
    "zoneName": "California zone 3",
    "epsgM": 26943,
    "baseProj4": "+proj=lcc +lat_0=36.5 +lon_0=-120.5 +lat_1=38.4333333333333 +lat_2=37.0666666666667 +x_0=2000000 +y_0=500000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 2227
  },
  {
    "id": "NAD83_26944",
    "state": "California",
    "datum": "NAD83",
    "zoneName": "California zone 4",
    "epsgM": 26944,
    "baseProj4": "+proj=lcc +lat_0=35.3333333333333 +lon_0=-119 +lat_1=37.25 +lat_2=36 +x_0=2000000 +y_0=500000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 2228
  },
  {
    "id": "NAD83_26945",
    "state": "California",
    "datum": "NAD83",
    "zoneName": "California zone 5",
    "epsgM": 26945,
    "baseProj4": "+proj=lcc +lat_0=33.5 +lon_0=-118 +lat_1=35.4666666666667 +lat_2=34.0333333333333 +x_0=2000000 +y_0=500000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 2229
  },
  {
    "id": "NAD83_26946",
    "state": "California",
    "datum": "NAD83",
    "zoneName": "California zone 6",
    "epsgM": 26946,
    "baseProj4": "+proj=lcc +lat_0=32.1666666666667 +lon_0=-116.25 +lat_1=33.8833333333333 +lat_2=32.7833333333333 +x_0=2000000 +y_0=500000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 2230
  },
  {
    "id": "NAD27_26741",
    "state": "California",
    "datum": "NAD27",
    "zoneName": "California zone I",
    "epsgFtUS": 26741,
    "baseProj4": "+proj=lcc +lat_0=39.3333333333333 +lon_0=-122 +lat_1=41.6666666666667 +lat_2=40 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_26742",
    "state": "California",
    "datum": "NAD27",
    "zoneName": "California zone II",
    "epsgFtUS": 26742,
    "baseProj4": "+proj=lcc +lat_0=37.6666666666667 +lon_0=-122 +lat_1=39.8333333333333 +lat_2=38.3333333333333 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_26743",
    "state": "California",
    "datum": "NAD27",
    "zoneName": "California zone III",
    "epsgFtUS": 26743,
    "baseProj4": "+proj=lcc +lat_0=36.5 +lon_0=-120.5 +lat_1=38.4333333333333 +lat_2=37.0666666666667 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_26744",
    "state": "California",
    "datum": "NAD27",
    "zoneName": "California zone IV",
    "epsgFtUS": 26744,
    "baseProj4": "+proj=lcc +lat_0=35.3333333333333 +lon_0=-119 +lat_1=37.25 +lat_2=36 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_26745",
    "state": "California",
    "datum": "NAD27",
    "zoneName": "California zone V",
    "epsgFtUS": 26745,
    "baseProj4": "+proj=lcc +lat_0=33.5 +lon_0=-118 +lat_1=35.4666666666667 +lat_2=34.0333333333333 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_26746",
    "state": "California",
    "datum": "NAD27",
    "zoneName": "California zone VI",
    "epsgFtUS": 26746,
    "baseProj4": "+proj=lcc +lat_0=32.1666666666667 +lon_0=-116.25 +lat_1=33.8833333333333 +lat_2=32.7833333333333 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD83_26954",
    "state": "Colorado",
    "datum": "NAD83",
    "zoneName": "Colorado Central",
    "epsgM": 26954,
    "baseProj4": "+proj=lcc +lat_0=37.8333333333333 +lon_0=-105.5 +lat_1=39.75 +lat_2=38.45 +x_0=914401.8289 +y_0=304800.6096 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 2232
  },
  {
    "id": "NAD83_26953",
    "state": "Colorado",
    "datum": "NAD83",
    "zoneName": "Colorado North",
    "epsgM": 26953,
    "baseProj4": "+proj=lcc +lat_0=39.3333333333333 +lon_0=-105.5 +lat_1=40.7833333333333 +lat_2=39.7166666666667 +x_0=914401.8289 +y_0=304800.6096 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 2231
  },
  {
    "id": "NAD83_26955",
    "state": "Colorado",
    "datum": "NAD83",
    "zoneName": "Colorado South",
    "epsgM": 26955,
    "baseProj4": "+proj=lcc +lat_0=36.6666666666667 +lon_0=-105.5 +lat_1=38.4333333333333 +lat_2=37.2333333333333 +x_0=914401.8289 +y_0=304800.6096 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 2233
  },
  {
    "id": "NAD27_26754",
    "state": "Colorado",
    "datum": "NAD27",
    "zoneName": "Colorado Central",
    "epsgFtUS": 26754,
    "baseProj4": "+proj=lcc +lat_0=37.8333333333333 +lon_0=-105.5 +lat_1=39.75 +lat_2=38.45 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_26753",
    "state": "Colorado",
    "datum": "NAD27",
    "zoneName": "Colorado North",
    "epsgFtUS": 26753,
    "baseProj4": "+proj=lcc +lat_0=39.3333333333333 +lon_0=-105.5 +lat_1=39.7166666666667 +lat_2=40.7833333333333 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_26755",
    "state": "Colorado",
    "datum": "NAD27",
    "zoneName": "Colorado South",
    "epsgFtUS": 26755,
    "baseProj4": "+proj=lcc +lat_0=36.6666666666667 +lon_0=-105.5 +lat_1=38.4333333333333 +lat_2=37.2333333333333 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD83_26956",
    "state": "Connecticut",
    "datum": "NAD83",
    "zoneName": "Connecticut",
    "epsgM": 26956,
    "baseProj4": "+proj=lcc +lat_0=40.8333333333333 +lon_0=-72.75 +lat_1=41.8666666666667 +lat_2=41.2 +x_0=304800.6096 +y_0=152400.3048 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 2234
  },
  {
    "id": "NAD27_26756",
    "state": "Connecticut",
    "datum": "NAD27",
    "zoneName": "Connecticut",
    "epsgFtUS": 26756,
    "baseProj4": "+proj=lcc +lat_0=40.8333333333333 +lon_0=-72.75 +lat_1=41.8666666666667 +lat_2=41.2 +x_0=182880.365760731 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD83_26957",
    "state": "Delaware",
    "datum": "NAD83",
    "zoneName": "Delaware",
    "epsgM": 26957,
    "baseProj4": "+proj=tmerc +lat_0=38 +lon_0=-75.4166666666667 +k=0.999995 +x_0=200000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 2235
  },
  {
    "id": "NAD27_26757",
    "state": "Delaware",
    "datum": "NAD27",
    "zoneName": "Delaware",
    "epsgFtUS": 26757,
    "baseProj4": "+proj=tmerc +lat_0=38 +lon_0=-75.4166666666667 +k=0.999995 +x_0=152400.30480061 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD83_26958",
    "state": "Florida",
    "datum": "NAD83",
    "zoneName": "Florida East",
    "epsgM": 26958,
    "baseProj4": "+proj=tmerc +lat_0=24.3333333333333 +lon_0=-81 +k=0.999941177 +x_0=200000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 2236
  },
  {
    "id": "NAD83_26960",
    "state": "Florida",
    "datum": "NAD83",
    "zoneName": "Florida North",
    "epsgM": 26960,
    "baseProj4": "+proj=lcc +lat_0=29 +lon_0=-84.5 +lat_1=30.75 +lat_2=29.5833333333333 +x_0=600000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 2238
  },
  {
    "id": "NAD83_26959",
    "state": "Florida",
    "datum": "NAD83",
    "zoneName": "Florida West",
    "epsgM": 26959,
    "baseProj4": "+proj=tmerc +lat_0=24.3333333333333 +lon_0=-82 +k=0.999941177 +x_0=200000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 2237
  },
  {
    "id": "NAD27_26758",
    "state": "Florida",
    "datum": "NAD27",
    "zoneName": "Florida East",
    "epsgFtUS": 26758,
    "baseProj4": "+proj=tmerc +lat_0=24.3333333333333 +lon_0=-81 +k=0.999941177 +x_0=152400.30480061 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_26760",
    "state": "Florida",
    "datum": "NAD27",
    "zoneName": "Florida North",
    "epsgFtUS": 26760,
    "baseProj4": "+proj=lcc +lat_0=29 +lon_0=-84.5 +lat_1=30.75 +lat_2=29.5833333333333 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_26759",
    "state": "Florida",
    "datum": "NAD27",
    "zoneName": "Florida West",
    "epsgFtUS": 26759,
    "baseProj4": "+proj=tmerc +lat_0=24.3333333333333 +lon_0=-82 +k=0.999941177 +x_0=152400.30480061 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD83_26966",
    "state": "Georgia",
    "datum": "NAD83",
    "zoneName": "Georgia East",
    "epsgM": 26966,
    "baseProj4": "+proj=tmerc +lat_0=30 +lon_0=-82.1666666666667 +k=0.9999 +x_0=200000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 2239
  },
  {
    "id": "NAD83_26967",
    "state": "Georgia",
    "datum": "NAD83",
    "zoneName": "Georgia West",
    "epsgM": 26967,
    "baseProj4": "+proj=tmerc +lat_0=30 +lon_0=-84.1666666666667 +k=0.9999 +x_0=700000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 2240
  },
  {
    "id": "NAD27_26766",
    "state": "Georgia",
    "datum": "NAD27",
    "zoneName": "Georgia East",
    "epsgFtUS": 26766,
    "baseProj4": "+proj=tmerc +lat_0=30 +lon_0=-82.1666666666667 +k=0.9999 +x_0=152400.30480061 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_26767",
    "state": "Georgia",
    "datum": "NAD27",
    "zoneName": "Georgia West",
    "epsgFtUS": 26767,
    "baseProj4": "+proj=tmerc +lat_0=30 +lon_0=-84.1666666666667 +k=0.9999 +x_0=152400.30480061 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD83_26961",
    "state": "Hawaii",
    "datum": "NAD83",
    "zoneName": "Hawaii zone 1",
    "epsgM": 26961,
    "baseProj4": "+proj=tmerc +lat_0=18.8333333333333 +lon_0=-155.5 +k=0.999966667 +x_0=500000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs"
  },
  {
    "id": "NAD83_26962",
    "state": "Hawaii",
    "datum": "NAD83",
    "zoneName": "Hawaii zone 2",
    "epsgM": 26962,
    "baseProj4": "+proj=tmerc +lat_0=20.3333333333333 +lon_0=-156.666666666667 +k=0.999966667 +x_0=500000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs"
  },
  {
    "id": "NAD83_26963",
    "state": "Hawaii",
    "datum": "NAD83",
    "zoneName": "Hawaii zone 3",
    "epsgM": 26963,
    "baseProj4": "+proj=tmerc +lat_0=21.1666666666667 +lon_0=-158 +k=0.99999 +x_0=500000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 3759
  },
  {
    "id": "NAD83_26964",
    "state": "Hawaii",
    "datum": "NAD83",
    "zoneName": "Hawaii zone 4",
    "epsgM": 26964,
    "baseProj4": "+proj=tmerc +lat_0=21.8333333333333 +lon_0=-159.5 +k=0.99999 +x_0=500000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs"
  },
  {
    "id": "NAD83_26965",
    "state": "Hawaii",
    "datum": "NAD83",
    "zoneName": "Hawaii zone 5",
    "epsgM": 26965,
    "baseProj4": "+proj=tmerc +lat_0=21.6666666666667 +lon_0=-160.166666666667 +k=1 +x_0=500000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs"
  },
  {
    "id": "NAD27_3561",
    "state": "Hawaii",
    "datum": "NAD27",
    "zoneName": "Hawaii zone 1 (Old Hawaiian)",
    "epsgFtUS": 3561,
    "baseProj4": "+proj=tmerc +lat_0=18.8333333333333 +lon_0=-155.5 +k=0.999966667 +x_0=152400.30480061 +y_0=0 +ellps=clrk66 +towgs84=61,-285,-181 +no_defs"
  },
  {
    "id": "NAD27_3562",
    "state": "Hawaii",
    "datum": "NAD27",
    "zoneName": "Hawaii zone 2 (Old Hawaiian)",
    "epsgFtUS": 3562,
    "baseProj4": "+proj=tmerc +lat_0=20.3333333333333 +lon_0=-156.666666666667 +k=0.999966667 +x_0=152400.30480061 +y_0=0 +ellps=clrk66 +towgs84=61,-285,-181 +no_defs"
  },
  {
    "id": "NAD27_3563",
    "state": "Hawaii",
    "datum": "NAD27",
    "zoneName": "Hawaii zone 3 (Old Hawaiian)",
    "epsgFtUS": 3563,
    "baseProj4": "+proj=tmerc +lat_0=21.1666666666667 +lon_0=-158 +k=0.99999 +x_0=152400.30480061 +y_0=0 +ellps=clrk66 +towgs84=61,-285,-181 +no_defs"
  },
  {
    "id": "NAD27_3564",
    "state": "Hawaii",
    "datum": "NAD27",
    "zoneName": "Hawaii zone 4 (Old Hawaiian)",
    "epsgFtUS": 3564,
    "baseProj4": "+proj=tmerc +lat_0=21.8333333333333 +lon_0=-159.5 +k=0.99999 +x_0=152400.30480061 +y_0=0 +ellps=clrk66 +towgs84=61,-285,-181 +no_defs"
  },
  {
    "id": "NAD27_3565",
    "state": "Hawaii",
    "datum": "NAD27",
    "zoneName": "Hawaii zone 5 (Old Hawaiian)",
    "epsgFtUS": 3565,
    "baseProj4": "+proj=tmerc +lat_0=21.6666666666667 +lon_0=-160.166666666667 +k=1 +x_0=152400.30480061 +y_0=0 +ellps=clrk66 +towgs84=61,-285,-181 +no_defs"
  },
  {
    "id": "NAD83_26969",
    "state": "Idaho",
    "datum": "NAD83",
    "zoneName": "Idaho Central",
    "epsgM": 26969,
    "baseProj4": "+proj=tmerc +lat_0=41.6666666666667 +lon_0=-114 +k=0.999947368 +x_0=500000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 2242
  },
  {
    "id": "NAD83_26968",
    "state": "Idaho",
    "datum": "NAD83",
    "zoneName": "Idaho East",
    "epsgM": 26968,
    "baseProj4": "+proj=tmerc +lat_0=41.6666666666667 +lon_0=-112.166666666667 +k=0.999947368 +x_0=200000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 2241
  },
  {
    "id": "NAD83_26970",
    "state": "Idaho",
    "datum": "NAD83",
    "zoneName": "Idaho West",
    "epsgM": 26970,
    "baseProj4": "+proj=tmerc +lat_0=41.6666666666667 +lon_0=-115.75 +k=0.999933333 +x_0=800000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 2243
  },
  {
    "id": "NAD27_26769",
    "state": "Idaho",
    "datum": "NAD27",
    "zoneName": "Idaho Central",
    "epsgFtUS": 26769,
    "baseProj4": "+proj=tmerc +lat_0=41.6666666666667 +lon_0=-114 +k=0.999947368 +x_0=152400.30480061 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_26768",
    "state": "Idaho",
    "datum": "NAD27",
    "zoneName": "Idaho East",
    "epsgFtUS": 26768,
    "baseProj4": "+proj=tmerc +lat_0=41.6666666666667 +lon_0=-112.166666666667 +k=0.999947368 +x_0=152400.30480061 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_26770",
    "state": "Idaho",
    "datum": "NAD27",
    "zoneName": "Idaho West",
    "epsgFtUS": 26770,
    "baseProj4": "+proj=tmerc +lat_0=41.6666666666667 +lon_0=-115.75 +k=0.999933333 +x_0=152400.30480061 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD83_26971",
    "state": "Illinois",
    "datum": "NAD83",
    "zoneName": "Illinois East",
    "epsgM": 26971,
    "baseProj4": "+proj=tmerc +lat_0=36.6666666666667 +lon_0=-88.3333333333333 +k=0.999975 +x_0=300000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 3435
  },
  {
    "id": "NAD83_26972",
    "state": "Illinois",
    "datum": "NAD83",
    "zoneName": "Illinois West",
    "epsgM": 26972,
    "baseProj4": "+proj=tmerc +lat_0=36.6666666666667 +lon_0=-90.1666666666667 +k=0.999941177 +x_0=700000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 3436
  },
  {
    "id": "NAD27_26771",
    "state": "Illinois",
    "datum": "NAD27",
    "zoneName": "Illinois East",
    "epsgFtUS": 26771,
    "baseProj4": "+proj=tmerc +lat_0=36.6666666666667 +lon_0=-88.3333333333333 +k=0.999975 +x_0=152400.30480061 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_26772",
    "state": "Illinois",
    "datum": "NAD27",
    "zoneName": "Illinois West",
    "epsgFtUS": 26772,
    "baseProj4": "+proj=tmerc +lat_0=36.6666666666667 +lon_0=-90.1666666666667 +k=0.999941177 +x_0=152400.30480061 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD83_26973",
    "state": "Indiana",
    "datum": "NAD83",
    "zoneName": "Indiana East",
    "epsgM": 26973,
    "baseProj4": "+proj=tmerc +lat_0=37.5 +lon_0=-85.6666666666667 +k=0.999966667 +x_0=100000 +y_0=250000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 2965
  },
  {
    "id": "NAD83_26974",
    "state": "Indiana",
    "datum": "NAD83",
    "zoneName": "Indiana West",
    "epsgM": 26974,
    "baseProj4": "+proj=tmerc +lat_0=37.5 +lon_0=-87.0833333333333 +k=0.999966667 +x_0=900000 +y_0=250000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 2966
  },
  {
    "id": "NAD27_26773",
    "state": "Indiana",
    "datum": "NAD27",
    "zoneName": "Indiana East",
    "epsgFtUS": 26773,
    "baseProj4": "+proj=tmerc +lat_0=37.5 +lon_0=-85.6666666666667 +k=0.999966667 +x_0=152400.30480061 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_26774",
    "state": "Indiana",
    "datum": "NAD27",
    "zoneName": "Indiana West",
    "epsgFtUS": 26774,
    "baseProj4": "+proj=tmerc +lat_0=37.5 +lon_0=-87.0833333333333 +k=0.999966667 +x_0=152400.30480061 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD83_26975",
    "state": "Iowa",
    "datum": "NAD83",
    "zoneName": "Iowa North",
    "epsgM": 26975,
    "baseProj4": "+proj=lcc +lat_0=41.5 +lon_0=-93.5 +lat_1=43.2666666666667 +lat_2=42.0666666666667 +x_0=1500000 +y_0=1000000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 3417
  },
  {
    "id": "NAD83_26976",
    "state": "Iowa",
    "datum": "NAD83",
    "zoneName": "Iowa South",
    "epsgM": 26976,
    "baseProj4": "+proj=lcc +lat_0=40 +lon_0=-93.5 +lat_1=41.7833333333333 +lat_2=40.6166666666667 +x_0=500000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 3418
  },
  {
    "id": "NAD27_26775",
    "state": "Iowa",
    "datum": "NAD27",
    "zoneName": "Iowa North",
    "epsgFtUS": 26775,
    "baseProj4": "+proj=lcc +lat_0=41.5 +lon_0=-93.5 +lat_1=43.2666666666667 +lat_2=42.0666666666667 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_26776",
    "state": "Iowa",
    "datum": "NAD27",
    "zoneName": "Iowa South",
    "epsgFtUS": 26776,
    "baseProj4": "+proj=lcc +lat_0=40 +lon_0=-93.5 +lat_1=41.7833333333333 +lat_2=40.6166666666667 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD83_26977",
    "state": "Kansas",
    "datum": "NAD83",
    "zoneName": "Kansas North",
    "epsgM": 26977,
    "baseProj4": "+proj=lcc +lat_0=38.3333333333333 +lon_0=-98 +lat_1=39.7833333333333 +lat_2=38.7166666666667 +x_0=400000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 3419
  },
  {
    "id": "NAD83_26978",
    "state": "Kansas",
    "datum": "NAD83",
    "zoneName": "Kansas South",
    "epsgM": 26978,
    "baseProj4": "+proj=lcc +lat_0=36.6666666666667 +lon_0=-98.5 +lat_1=38.5666666666667 +lat_2=37.2666666666667 +x_0=400000 +y_0=400000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 3420
  },
  {
    "id": "NAD27_26777",
    "state": "Kansas",
    "datum": "NAD27",
    "zoneName": "Kansas North",
    "epsgFtUS": 26777,
    "baseProj4": "+proj=lcc +lat_0=38.3333333333333 +lon_0=-98 +lat_1=39.7833333333333 +lat_2=38.7166666666667 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_26778",
    "state": "Kansas",
    "datum": "NAD27",
    "zoneName": "Kansas South",
    "epsgFtUS": 26778,
    "baseProj4": "+proj=lcc +lat_0=36.6666666666667 +lon_0=-98.5 +lat_1=38.5666666666667 +lat_2=37.2666666666667 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD83_2205",
    "state": "Kentucky",
    "datum": "NAD83",
    "zoneName": "Kentucky North",
    "epsgM": 2205,
    "baseProj4": "+proj=lcc +lat_0=37.5 +lon_0=-84.25 +lat_1=37.9666666666667 +lat_2=38.9666666666667 +x_0=500000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 2246
  },
  {
    "id": "NAD83_3088",
    "state": "Kentucky",
    "datum": "NAD83",
    "zoneName": "Kentucky Single Zone",
    "epsgM": 3088,
    "baseProj4": "+proj=lcc +lat_0=36.3333333333333 +lon_0=-85.75 +lat_1=37.0833333333333 +lat_2=38.6666666666667 +x_0=1500000 +y_0=1000000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 3089
  },
  {
    "id": "NAD83_26980",
    "state": "Kentucky",
    "datum": "NAD83",
    "zoneName": "Kentucky South",
    "epsgM": 26980,
    "baseProj4": "+proj=lcc +lat_0=36.3333333333333 +lon_0=-85.75 +lat_1=37.9333333333333 +lat_2=36.7333333333333 +x_0=500000 +y_0=500000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 2247
  },
  {
    "id": "NAD27_26779",
    "state": "Kentucky",
    "datum": "NAD27",
    "zoneName": "Kentucky North",
    "epsgFtUS": 26779,
    "baseProj4": "+proj=lcc +lat_0=37.5 +lon_0=-84.25 +lat_1=37.9666666666667 +lat_2=38.9666666666667 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_26780",
    "state": "Kentucky",
    "datum": "NAD27",
    "zoneName": "Kentucky South",
    "epsgFtUS": 26780,
    "baseProj4": "+proj=lcc +lat_0=36.3333333333333 +lon_0=-85.75 +lat_1=36.7333333333333 +lat_2=37.9333333333333 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD83_26981",
    "state": "Louisiana",
    "datum": "NAD83",
    "zoneName": "Louisiana North",
    "epsgM": 26981,
    "baseProj4": "+proj=lcc +lat_0=30.5 +lon_0=-92.5 +lat_1=32.6666666666667 +lat_2=31.1666666666667 +x_0=1000000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 3451
  },
  {
    "id": "NAD83_26982",
    "state": "Louisiana",
    "datum": "NAD83",
    "zoneName": "Louisiana South",
    "epsgM": 26982,
    "baseProj4": "+proj=lcc +lat_0=28.5 +lon_0=-91.3333333333333 +lat_1=30.7 +lat_2=29.3 +x_0=1000000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 3452
  },
  {
    "id": "NAD27_26781",
    "state": "Louisiana",
    "datum": "NAD27",
    "zoneName": "Louisiana North",
    "epsgFtUS": 26781,
    "baseProj4": "+proj=lcc +lat_0=30.6666666666667 +lon_0=-92.5 +lat_1=31.1666666666667 +lat_2=32.6666666666667 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_26782",
    "state": "Louisiana",
    "datum": "NAD27",
    "zoneName": "Louisiana South",
    "epsgFtUS": 26782,
    "baseProj4": "+proj=lcc +lat_0=28.6666666666667 +lon_0=-91.3333333333333 +lat_1=29.3 +lat_2=30.7 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD83_26983",
    "state": "Maine",
    "datum": "NAD83",
    "zoneName": "Maine East",
    "epsgM": 26983,
    "baseProj4": "+proj=tmerc +lat_0=43.6666666666667 +lon_0=-68.5 +k=0.9999 +x_0=300000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 26847
  },
  {
    "id": "NAD83_26984",
    "state": "Maine",
    "datum": "NAD83",
    "zoneName": "Maine West",
    "epsgM": 26984,
    "baseProj4": "+proj=tmerc +lat_0=42.8333333333333 +lon_0=-70.1666666666667 +k=0.999966667 +x_0=900000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 26848
  },
  {
    "id": "NAD27_26783",
    "state": "Maine",
    "datum": "NAD27",
    "zoneName": "Maine East",
    "epsgFtUS": 26783,
    "baseProj4": "+proj=tmerc +lat_0=43.8333333333333 +lon_0=-68.5 +k=0.9999 +x_0=152400.30480061 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_26784",
    "state": "Maine",
    "datum": "NAD27",
    "zoneName": "Maine West",
    "epsgFtUS": 26784,
    "baseProj4": "+proj=tmerc +lat_0=42.8333333333333 +lon_0=-70.1666666666667 +k=0.999966667 +x_0=152400.30480061 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD83_26985",
    "state": "Maryland",
    "datum": "NAD83",
    "zoneName": "Maryland",
    "epsgM": 26985,
    "baseProj4": "+proj=lcc +lat_0=37.6666666666667 +lon_0=-77 +lat_1=39.45 +lat_2=38.3 +x_0=400000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 2248
  },
  {
    "id": "NAD27_26785",
    "state": "Maryland",
    "datum": "NAD27",
    "zoneName": "Maryland",
    "epsgFtUS": 26785,
    "baseProj4": "+proj=lcc +lat_0=37.8333333333333 +lon_0=-77 +lat_1=38.3 +lat_2=39.45 +x_0=243840.487680975 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD83_26987",
    "state": "Massachusetts",
    "datum": "NAD83",
    "zoneName": "Massachusetts Island",
    "epsgM": 26987,
    "baseProj4": "+proj=lcc +lat_0=41 +lon_0=-70.5 +lat_1=41.4833333333333 +lat_2=41.2833333333333 +x_0=500000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 2250
  },
  {
    "id": "NAD83_26986",
    "state": "Massachusetts",
    "datum": "NAD83",
    "zoneName": "Massachusetts Mainland",
    "epsgM": 26986,
    "baseProj4": "+proj=lcc +lat_0=41 +lon_0=-71.5 +lat_1=42.6833333333333 +lat_2=41.7166666666667 +x_0=200000 +y_0=750000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 2249
  },
  {
    "id": "NAD27_26787",
    "state": "Massachusetts",
    "datum": "NAD27",
    "zoneName": "Massachusetts Island",
    "epsgFtUS": 26787,
    "baseProj4": "+proj=lcc +lat_0=41 +lon_0=-70.5 +lat_1=41.2833333333333 +lat_2=41.4833333333333 +x_0=60960.1219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_26786",
    "state": "Massachusetts",
    "datum": "NAD27",
    "zoneName": "Massachusetts Mainland",
    "epsgFtUS": 26786,
    "baseProj4": "+proj=lcc +lat_0=41 +lon_0=-71.5 +lat_1=41.7166666666667 +lat_2=42.6833333333333 +x_0=182880.365760731 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD83_26989",
    "state": "Michigan",
    "datum": "NAD83",
    "zoneName": "Michigan Central",
    "epsgM": 26989,
    "baseProj4": "+proj=lcc +lat_0=43.3166666666667 +lon_0=-84.3666666666667 +lat_1=45.7 +lat_2=44.1833333333333 +x_0=6000000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs"
  },
  {
    "id": "NAD83_26988",
    "state": "Michigan",
    "datum": "NAD83",
    "zoneName": "Michigan North",
    "epsgM": 26988,
    "baseProj4": "+proj=lcc +lat_0=44.7833333333333 +lon_0=-87 +lat_1=47.0833333333333 +lat_2=45.4833333333333 +x_0=8000000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs"
  },
  {
    "id": "NAD83_26990",
    "state": "Michigan",
    "datum": "NAD83",
    "zoneName": "Michigan South",
    "epsgM": 26990,
    "baseProj4": "+proj=lcc +lat_0=41.5 +lon_0=-84.3666666666667 +lat_1=43.6666666666667 +lat_2=42.1 +x_0=4000000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs"
  },
  {
    "id": "NAD27_6201",
    "state": "Michigan",
    "datum": "NAD27",
    "zoneName": "Michigan Central",
    "epsgFtUS": 6201,
    "baseProj4": "+proj=lcc +lat_0=43.3166666666667 +lon_0=-84.3333333333333 +lat_1=44.1833333333333 +lat_2=45.7 +x_0=609601.219202438 +y_0=0 +k_0=1.0000382 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_5623",
    "state": "Michigan",
    "datum": "NAD27",
    "zoneName": "Michigan East",
    "epsgFtUS": 5623,
    "baseProj4": "+proj=tmerc +lat_0=41.5 +lon_0=-83.6666666666667 +k=0.999942857 +x_0=152400.30480061 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_6966",
    "state": "Michigan",
    "datum": "NAD27",
    "zoneName": "Michigan North",
    "epsgFtUS": 6966,
    "baseProj4": "+proj=lcc +lat_0=44.7833333333333 +lon_0=-87 +lat_1=45.4833333333333 +lat_2=47.0833333333333 +x_0=609601.219202438 +y_0=0 +k_0=1.0000382 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_5624",
    "state": "Michigan",
    "datum": "NAD27",
    "zoneName": "Michigan Old Central",
    "epsgFtUS": 5624,
    "baseProj4": "+proj=tmerc +lat_0=41.5 +lon_0=-85.75 +k=0.999909091 +x_0=152400.30480061 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_6202",
    "state": "Michigan",
    "datum": "NAD27",
    "zoneName": "Michigan South",
    "epsgFtUS": 6202,
    "baseProj4": "+proj=lcc +lat_0=41.5 +lon_0=-84.3333333333333 +lat_1=42.1 +lat_2=43.6666666666667 +x_0=609601.219202438 +y_0=0 +k_0=1.0000382 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_5625",
    "state": "Michigan",
    "datum": "NAD27",
    "zoneName": "Michigan West",
    "epsgFtUS": 5625,
    "baseProj4": "+proj=tmerc +lat_0=41.5 +lon_0=-88.75 +k=0.999909091 +x_0=152400.30480061 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD83_26992",
    "state": "Minnesota",
    "datum": "NAD83",
    "zoneName": "Minnesota Central",
    "epsgM": 26992,
    "baseProj4": "+proj=lcc +lat_0=45 +lon_0=-94.25 +lat_1=47.05 +lat_2=45.6166666666667 +x_0=800000 +y_0=100000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 26850
  },
  {
    "id": "NAD83_26991",
    "state": "Minnesota",
    "datum": "NAD83",
    "zoneName": "Minnesota North",
    "epsgM": 26991,
    "baseProj4": "+proj=lcc +lat_0=46.5 +lon_0=-93.1 +lat_1=48.6333333333333 +lat_2=47.0333333333333 +x_0=800000 +y_0=100000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 26849
  },
  {
    "id": "NAD83_26993",
    "state": "Minnesota",
    "datum": "NAD83",
    "zoneName": "Minnesota South",
    "epsgM": 26993,
    "baseProj4": "+proj=lcc +lat_0=43 +lon_0=-94 +lat_1=45.2166666666667 +lat_2=43.7833333333333 +x_0=800000 +y_0=100000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 26851
  },
  {
    "id": "NAD27_26792",
    "state": "Minnesota",
    "datum": "NAD27",
    "zoneName": "Minnesota Central",
    "epsgFtUS": 26792,
    "baseProj4": "+proj=lcc +lat_0=45 +lon_0=-94.25 +lat_1=45.6166666666667 +lat_2=47.05 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_26791",
    "state": "Minnesota",
    "datum": "NAD27",
    "zoneName": "Minnesota North",
    "epsgFtUS": 26791,
    "baseProj4": "+proj=lcc +lat_0=46.5 +lon_0=-93.1 +lat_1=47.0333333333333 +lat_2=48.6333333333333 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_26793",
    "state": "Minnesota",
    "datum": "NAD27",
    "zoneName": "Minnesota South",
    "epsgFtUS": 26793,
    "baseProj4": "+proj=lcc +lat_0=43 +lon_0=-94 +lat_1=43.7833333333333 +lat_2=45.2166666666667 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD83_26994",
    "state": "Mississippi",
    "datum": "NAD83",
    "zoneName": "Mississippi East",
    "epsgM": 26994,
    "baseProj4": "+proj=tmerc +lat_0=29.5 +lon_0=-88.8333333333333 +k=0.99995 +x_0=300000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 2254
  },
  {
    "id": "NAD83_26995",
    "state": "Mississippi",
    "datum": "NAD83",
    "zoneName": "Mississippi West",
    "epsgM": 26995,
    "baseProj4": "+proj=tmerc +lat_0=29.5 +lon_0=-90.3333333333333 +k=0.99995 +x_0=700000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 2255
  },
  {
    "id": "NAD27_26794",
    "state": "Mississippi",
    "datum": "NAD27",
    "zoneName": "Mississippi East",
    "epsgFtUS": 26794,
    "baseProj4": "+proj=tmerc +lat_0=29.6666666666667 +lon_0=-88.8333333333333 +k=0.99996 +x_0=152400.30480061 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_26795",
    "state": "Mississippi",
    "datum": "NAD27",
    "zoneName": "Mississippi West",
    "epsgFtUS": 26795,
    "baseProj4": "+proj=tmerc +lat_0=30.5 +lon_0=-90.3333333333333 +k=0.999941177 +x_0=152400.30480061 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD83_26997",
    "state": "Missouri",
    "datum": "NAD83",
    "zoneName": "Missouri Central",
    "epsgM": 26997,
    "baseProj4": "+proj=tmerc +lat_0=35.8333333333333 +lon_0=-92.5 +k=0.999933333 +x_0=500000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs"
  },
  {
    "id": "NAD83_26996",
    "state": "Missouri",
    "datum": "NAD83",
    "zoneName": "Missouri East",
    "epsgM": 26996,
    "baseProj4": "+proj=tmerc +lat_0=35.8333333333333 +lon_0=-90.5 +k=0.999933333 +x_0=250000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs"
  },
  {
    "id": "NAD83_26998",
    "state": "Missouri",
    "datum": "NAD83",
    "zoneName": "Missouri West",
    "epsgM": 26998,
    "baseProj4": "+proj=tmerc +lat_0=36.1666666666667 +lon_0=-94.5 +k=0.999941177 +x_0=850000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs"
  },
  {
    "id": "NAD27_26797",
    "state": "Missouri",
    "datum": "NAD27",
    "zoneName": "Missouri Central",
    "epsgFtUS": 26797,
    "baseProj4": "+proj=tmerc +lat_0=35.8333333333333 +lon_0=-92.5 +k=0.999933333 +x_0=152400.30480061 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_26796",
    "state": "Missouri",
    "datum": "NAD27",
    "zoneName": "Missouri East",
    "epsgFtUS": 26796,
    "baseProj4": "+proj=tmerc +lat_0=35.8333333333333 +lon_0=-90.5 +k=0.999933333 +x_0=152400.30480061 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_26798",
    "state": "Missouri",
    "datum": "NAD27",
    "zoneName": "Missouri West",
    "epsgFtUS": 26798,
    "baseProj4": "+proj=tmerc +lat_0=36.1666666666667 +lon_0=-94.5 +k=0.999941177 +x_0=152400.30480061 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD83_32100",
    "state": "Montana",
    "datum": "NAD83",
    "zoneName": "Montana",
    "epsgM": 32100,
    "baseProj4": "+proj=lcc +lat_0=44.25 +lon_0=-109.5 +lat_1=49 +lat_2=45 +x_0=600000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs"
  },
  {
    "id": "NAD27_32002",
    "state": "Montana",
    "datum": "NAD27",
    "zoneName": "Montana Central",
    "epsgFtUS": 32002,
    "baseProj4": "+proj=lcc +lat_0=45.8333333333333 +lon_0=-109.5 +lat_1=47.8833333333333 +lat_2=46.45 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_32001",
    "state": "Montana",
    "datum": "NAD27",
    "zoneName": "Montana North",
    "epsgFtUS": 32001,
    "baseProj4": "+proj=lcc +lat_0=47 +lon_0=-109.5 +lat_1=48.7166666666667 +lat_2=47.85 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_32003",
    "state": "Montana",
    "datum": "NAD27",
    "zoneName": "Montana South",
    "epsgFtUS": 32003,
    "baseProj4": "+proj=lcc +lat_0=44 +lon_0=-109.5 +lat_1=46.4 +lat_2=44.8666666666667 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD83_32104",
    "state": "Nebraska",
    "datum": "NAD83",
    "zoneName": "Nebraska",
    "epsgM": 32104,
    "baseProj4": "+proj=lcc +lat_0=39.8333333333333 +lon_0=-100 +lat_1=43 +lat_2=40 +x_0=500000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 26852
  },
  {
    "id": "NAD27_32005",
    "state": "Nebraska",
    "datum": "NAD27",
    "zoneName": "Nebraska North",
    "epsgFtUS": 32005,
    "baseProj4": "+proj=lcc +lat_0=41.3333333333333 +lon_0=-100 +lat_1=41.85 +lat_2=42.8166666666667 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_32006",
    "state": "Nebraska",
    "datum": "NAD27",
    "zoneName": "Nebraska South",
    "epsgFtUS": 32006,
    "baseProj4": "+proj=lcc +lat_0=39.6666666666667 +lon_0=-99.5 +lat_1=40.2833333333333 +lat_2=41.7166666666667 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD83_32108",
    "state": "Nevada",
    "datum": "NAD83",
    "zoneName": "Nevada Central",
    "epsgM": 32108,
    "baseProj4": "+proj=tmerc +lat_0=34.75 +lon_0=-116.666666666667 +k=0.9999 +x_0=500000 +y_0=6000000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 3422
  },
  {
    "id": "NAD83_32107",
    "state": "Nevada",
    "datum": "NAD83",
    "zoneName": "Nevada East",
    "epsgM": 32107,
    "baseProj4": "+proj=tmerc +lat_0=34.75 +lon_0=-115.583333333333 +k=0.9999 +x_0=200000 +y_0=8000000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 3421
  },
  {
    "id": "NAD83_32109",
    "state": "Nevada",
    "datum": "NAD83",
    "zoneName": "Nevada West",
    "epsgM": 32109,
    "baseProj4": "+proj=tmerc +lat_0=34.75 +lon_0=-118.583333333333 +k=0.9999 +x_0=800000 +y_0=4000000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 3423
  },
  {
    "id": "NAD27_32008",
    "state": "Nevada",
    "datum": "NAD27",
    "zoneName": "Nevada Central",
    "epsgFtUS": 32008,
    "baseProj4": "+proj=tmerc +lat_0=34.75 +lon_0=-116.666666666667 +k=0.9999 +x_0=152400.30480061 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_32007",
    "state": "Nevada",
    "datum": "NAD27",
    "zoneName": "Nevada East",
    "epsgFtUS": 32007,
    "baseProj4": "+proj=tmerc +lat_0=34.75 +lon_0=-115.583333333333 +k=0.9999 +x_0=152400.30480061 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_32009",
    "state": "Nevada",
    "datum": "NAD27",
    "zoneName": "Nevada West",
    "epsgFtUS": 32009,
    "baseProj4": "+proj=tmerc +lat_0=34.75 +lon_0=-118.583333333333 +k=0.9999 +x_0=152400.30480061 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD83_32110",
    "state": "New Hampshire",
    "datum": "NAD83",
    "zoneName": "New Hampshire",
    "epsgM": 32110,
    "baseProj4": "+proj=tmerc +lat_0=42.5 +lon_0=-71.6666666666667 +k=0.999966667 +x_0=300000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 3437
  },
  {
    "id": "NAD27_32010",
    "state": "New Hampshire",
    "datum": "NAD27",
    "zoneName": "New Hampshire",
    "epsgFtUS": 32010,
    "baseProj4": "+proj=tmerc +lat_0=42.5 +lon_0=-71.6666666666667 +k=0.999966667 +x_0=152400.30480061 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD83_32111",
    "state": "New Jersey",
    "datum": "NAD83",
    "zoneName": "New Jersey",
    "epsgM": 32111,
    "baseProj4": "+proj=tmerc +lat_0=38.8333333333333 +lon_0=-74.5 +k=0.9999 +x_0=150000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 3424
  },
  {
    "id": "NAD27_32011",
    "state": "New Jersey",
    "datum": "NAD27",
    "zoneName": "New Jersey",
    "epsgFtUS": 32011,
    "baseProj4": "+proj=tmerc +lat_0=38.8333333333333 +lon_0=-74.6666666666667 +k=0.999975 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD83_32113",
    "state": "New Mexico",
    "datum": "NAD83",
    "zoneName": "New Mexico Central",
    "epsgM": 32113,
    "baseProj4": "+proj=tmerc +lat_0=31 +lon_0=-106.25 +k=0.9999 +x_0=500000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 2258
  },
  {
    "id": "NAD83_32112",
    "state": "New Mexico",
    "datum": "NAD83",
    "zoneName": "New Mexico East",
    "epsgM": 32112,
    "baseProj4": "+proj=tmerc +lat_0=31 +lon_0=-104.333333333333 +k=0.999909091 +x_0=165000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 2257
  },
  {
    "id": "NAD83_32114",
    "state": "New Mexico",
    "datum": "NAD83",
    "zoneName": "New Mexico West",
    "epsgM": 32114,
    "baseProj4": "+proj=tmerc +lat_0=31 +lon_0=-107.833333333333 +k=0.999916667 +x_0=830000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 2259
  },
  {
    "id": "NAD27_32013",
    "state": "New Mexico",
    "datum": "NAD27",
    "zoneName": "New Mexico Central",
    "epsgFtUS": 32013,
    "baseProj4": "+proj=tmerc +lat_0=31 +lon_0=-106.25 +k=0.9999 +x_0=152400.30480061 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_32012",
    "state": "New Mexico",
    "datum": "NAD27",
    "zoneName": "New Mexico East",
    "epsgFtUS": 32012,
    "baseProj4": "+proj=tmerc +lat_0=31 +lon_0=-104.333333333333 +k=0.999909091 +x_0=152400.30480061 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_32014",
    "state": "New Mexico",
    "datum": "NAD27",
    "zoneName": "New Mexico West",
    "epsgFtUS": 32014,
    "baseProj4": "+proj=tmerc +lat_0=31 +lon_0=-107.833333333333 +k=0.999916667 +x_0=152400.30480061 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD83_32116",
    "state": "New York",
    "datum": "NAD83",
    "zoneName": "New York Central",
    "epsgM": 32116,
    "baseProj4": "+proj=tmerc +lat_0=40 +lon_0=-76.5833333333333 +k=0.9999375 +x_0=250000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 2261
  },
  {
    "id": "NAD83_32115",
    "state": "New York",
    "datum": "NAD83",
    "zoneName": "New York East",
    "epsgM": 32115,
    "baseProj4": "+proj=tmerc +lat_0=38.8333333333333 +lon_0=-74.5 +k=0.9999 +x_0=150000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 2260
  },
  {
    "id": "NAD83_32118",
    "state": "New York",
    "datum": "NAD83",
    "zoneName": "New York Long Island",
    "epsgM": 32118,
    "baseProj4": "+proj=lcc +lat_0=40.1666666666667 +lon_0=-74 +lat_1=41.0333333333333 +lat_2=40.6666666666667 +x_0=300000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 2263
  },
  {
    "id": "NAD83_32117",
    "state": "New York",
    "datum": "NAD83",
    "zoneName": "New York West",
    "epsgM": 32117,
    "baseProj4": "+proj=tmerc +lat_0=40 +lon_0=-78.5833333333333 +k=0.9999375 +x_0=350000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 2262
  },
  {
    "id": "NAD27_32016",
    "state": "New York",
    "datum": "NAD27",
    "zoneName": "New York Central",
    "epsgFtUS": 32016,
    "baseProj4": "+proj=tmerc +lat_0=40 +lon_0=-76.5833333333333 +k=0.9999375 +x_0=152400.30480061 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_32015",
    "state": "New York",
    "datum": "NAD27",
    "zoneName": "New York East",
    "epsgFtUS": 32015,
    "baseProj4": "+proj=tmerc +lat_0=40 +lon_0=-74.3333333333333 +k=0.999966667 +x_0=152400.30480061 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_4456",
    "state": "New York",
    "datum": "NAD27",
    "zoneName": "New York Long Island",
    "epsgFtUS": 4456,
    "baseProj4": "+proj=lcc +lat_0=40.5 +lon_0=-74 +lat_1=41.0333333333333 +lat_2=40.6666666666667 +x_0=609601.219202438 +y_0=30480.0609601219 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_32017",
    "state": "New York",
    "datum": "NAD27",
    "zoneName": "New York West",
    "epsgFtUS": 32017,
    "baseProj4": "+proj=tmerc +lat_0=40 +lon_0=-78.5833333333333 +k=0.9999375 +x_0=152400.30480061 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD83_32119",
    "state": "North Carolina",
    "datum": "NAD83",
    "zoneName": "North Carolina",
    "epsgM": 32119,
    "baseProj4": "+proj=lcc +lat_0=33.75 +lon_0=-79 +lat_1=36.1666666666667 +lat_2=34.3333333333333 +x_0=609601.22 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 2264
  },
  {
    "id": "NAD27_32019",
    "state": "North Carolina",
    "datum": "NAD27",
    "zoneName": "North Carolina",
    "epsgFtUS": 32019,
    "baseProj4": "+proj=lcc +lat_0=33.75 +lon_0=-79 +lat_1=34.3333333333333 +lat_2=36.1666666666667 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD83_32120",
    "state": "North Dakota",
    "datum": "NAD83",
    "zoneName": "North Dakota North",
    "epsgM": 32120,
    "baseProj4": "+proj=lcc +lat_0=47 +lon_0=-100.5 +lat_1=48.7333333333333 +lat_2=47.4333333333333 +x_0=600000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs"
  },
  {
    "id": "NAD83_32121",
    "state": "North Dakota",
    "datum": "NAD83",
    "zoneName": "North Dakota South",
    "epsgM": 32121,
    "baseProj4": "+proj=lcc +lat_0=45.6666666666667 +lon_0=-100.5 +lat_1=47.4833333333333 +lat_2=46.1833333333333 +x_0=600000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs"
  },
  {
    "id": "NAD27_32020",
    "state": "North Dakota",
    "datum": "NAD27",
    "zoneName": "North Dakota North",
    "epsgFtUS": 32020,
    "baseProj4": "+proj=lcc +lat_0=47 +lon_0=-100.5 +lat_1=47.4333333333333 +lat_2=48.7333333333333 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_32021",
    "state": "North Dakota",
    "datum": "NAD27",
    "zoneName": "North Dakota South",
    "epsgFtUS": 32021,
    "baseProj4": "+proj=lcc +lat_0=45.6666666666667 +lon_0=-100.5 +lat_1=46.1833333333333 +lat_2=47.4833333333333 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD83_32122",
    "state": "Ohio",
    "datum": "NAD83",
    "zoneName": "Ohio North",
    "epsgM": 32122,
    "baseProj4": "+proj=lcc +lat_0=39.6666666666667 +lon_0=-82.5 +lat_1=41.7 +lat_2=40.4333333333333 +x_0=600000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 3734
  },
  {
    "id": "NAD83_32123",
    "state": "Ohio",
    "datum": "NAD83",
    "zoneName": "Ohio South",
    "epsgM": 32123,
    "baseProj4": "+proj=lcc +lat_0=38 +lon_0=-82.5 +lat_1=40.0333333333333 +lat_2=38.7333333333333 +x_0=600000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 3735
  },
  {
    "id": "NAD27_32022",
    "state": "Ohio",
    "datum": "NAD27",
    "zoneName": "Ohio North",
    "epsgFtUS": 32022,
    "baseProj4": "+proj=lcc +lat_0=39.6666666666667 +lon_0=-82.5 +lat_1=40.4333333333333 +lat_2=41.7 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_32023",
    "state": "Ohio",
    "datum": "NAD27",
    "zoneName": "Ohio South",
    "epsgFtUS": 32023,
    "baseProj4": "+proj=lcc +lat_0=38 +lon_0=-82.5 +lat_1=38.7333333333333 +lat_2=40.0333333333333 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD83_32124",
    "state": "Oklahoma",
    "datum": "NAD83",
    "zoneName": "Oklahoma North",
    "epsgM": 32124,
    "baseProj4": "+proj=lcc +lat_0=35 +lon_0=-98 +lat_1=36.7666666666667 +lat_2=35.5666666666667 +x_0=600000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 2267
  },
  {
    "id": "NAD83_32125",
    "state": "Oklahoma",
    "datum": "NAD83",
    "zoneName": "Oklahoma South",
    "epsgM": 32125,
    "baseProj4": "+proj=lcc +lat_0=33.3333333333333 +lon_0=-98 +lat_1=35.2333333333333 +lat_2=33.9333333333333 +x_0=600000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 2268
  },
  {
    "id": "NAD27_32024",
    "state": "Oklahoma",
    "datum": "NAD27",
    "zoneName": "Oklahoma North",
    "epsgFtUS": 32024,
    "baseProj4": "+proj=lcc +lat_0=35 +lon_0=-98 +lat_1=35.5666666666667 +lat_2=36.7666666666667 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_32025",
    "state": "Oklahoma",
    "datum": "NAD27",
    "zoneName": "Oklahoma South",
    "epsgFtUS": 32025,
    "baseProj4": "+proj=lcc +lat_0=33.3333333333333 +lon_0=-98 +lat_1=33.9333333333333 +lat_2=35.2333333333333 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD83_32126",
    "state": "Oregon",
    "datum": "NAD83",
    "zoneName": "Oregon North",
    "epsgM": 32126,
    "baseProj4": "+proj=lcc +lat_0=43.6666666666667 +lon_0=-120.5 +lat_1=46 +lat_2=44.3333333333333 +x_0=2500000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs"
  },
  {
    "id": "NAD83_32127",
    "state": "Oregon",
    "datum": "NAD83",
    "zoneName": "Oregon South",
    "epsgM": 32127,
    "baseProj4": "+proj=lcc +lat_0=41.6666666666667 +lon_0=-120.5 +lat_1=44 +lat_2=42.3333333333333 +x_0=1500000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs"
  },
  {
    "id": "NAD27_32026",
    "state": "Oregon",
    "datum": "NAD27",
    "zoneName": "Oregon North",
    "epsgFtUS": 32026,
    "baseProj4": "+proj=lcc +lat_0=43.6666666666667 +lon_0=-120.5 +lat_1=44.3333333333333 +lat_2=46 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_32027",
    "state": "Oregon",
    "datum": "NAD27",
    "zoneName": "Oregon South",
    "epsgFtUS": 32027,
    "baseProj4": "+proj=lcc +lat_0=41.6666666666667 +lon_0=-120.5 +lat_1=42.3333333333333 +lat_2=44 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD83_32128",
    "state": "Pennsylvania",
    "datum": "NAD83",
    "zoneName": "Pennsylvania North",
    "epsgM": 32128,
    "baseProj4": "+proj=lcc +lat_0=40.1666666666667 +lon_0=-77.75 +lat_1=41.95 +lat_2=40.8833333333333 +x_0=600000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 2271
  },
  {
    "id": "NAD83_32129",
    "state": "Pennsylvania",
    "datum": "NAD83",
    "zoneName": "Pennsylvania South",
    "epsgM": 32129,
    "baseProj4": "+proj=lcc +lat_0=39.3333333333333 +lon_0=-77.75 +lat_1=40.9666666666667 +lat_2=39.9333333333333 +x_0=600000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 2272
  },
  {
    "id": "NAD27_32028",
    "state": "Pennsylvania",
    "datum": "NAD27",
    "zoneName": "Pennsylvania North",
    "epsgFtUS": 32028,
    "baseProj4": "+proj=lcc +lat_0=40.1666666666667 +lon_0=-77.75 +lat_1=40.8833333333333 +lat_2=41.95 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_4455",
    "state": "Pennsylvania",
    "datum": "NAD27",
    "zoneName": "Pennsylvania South",
    "epsgFtUS": 4455,
    "baseProj4": "+proj=lcc +lat_0=39.3333333333333 +lon_0=-77.75 +lat_1=40.9666666666667 +lat_2=39.9333333333333 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD83_32161",
    "state": "Puerto Rico",
    "datum": "NAD83",
    "zoneName": "Puerto Rico & Virgin Is.",
    "epsgM": 32161,
    "baseProj4": "+proj=lcc +lat_0=17.8333333333333 +lon_0=-66.4333333333333 +lat_1=18.4333333333333 +lat_2=18.0333333333333 +x_0=200000 +y_0=200000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs"
  },
  {
    "id": "NAD27_3991",
    "state": "Puerto Rico",
    "datum": "NAD27",
    "zoneName": "Puerto Rico & Virgin Is.",
    "epsgFtUS": 3991,
    "baseProj4": "+proj=lcc +lat_0=17.83333333333333 +lon_0=-66.43333333333334 +lat_1=18.03333333333333 +lat_2=18.43333333333333 +x_0=152400.3048006096 +y_0=0 +ellps=clrk66 +towgs84=11,72,-101 +no_defs"
  },
  {
    "id": "NAD83_32130",
    "state": "Rhode Island",
    "datum": "NAD83",
    "zoneName": "Rhode Island",
    "epsgM": 32130,
    "baseProj4": "+proj=tmerc +lat_0=41.0833333333333 +lon_0=-71.5 +k=0.99999375 +x_0=100000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 3438
  },
  {
    "id": "NAD27_32030",
    "state": "Rhode Island",
    "datum": "NAD27",
    "zoneName": "Rhode Island",
    "epsgFtUS": 32030,
    "baseProj4": "+proj=tmerc +lat_0=41.0833333333333 +lon_0=-71.5 +k=0.9999938 +x_0=152400.30480061 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD83_32133",
    "state": "South Carolina",
    "datum": "NAD83",
    "zoneName": "South Carolina",
    "epsgM": 32133,
    "baseProj4": "+proj=lcc +lat_0=31.8333333333333 +lon_0=-81 +lat_1=34.8333333333333 +lat_2=32.5 +x_0=609600 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs"
  },
  {
    "id": "NAD27_32031",
    "state": "South Carolina",
    "datum": "NAD27",
    "zoneName": "South Carolina North",
    "epsgFtUS": 32031,
    "baseProj4": "+proj=lcc +lat_0=33 +lon_0=-81 +lat_1=33.7666666666667 +lat_2=34.9666666666667 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_32033",
    "state": "South Carolina",
    "datum": "NAD27",
    "zoneName": "South Carolina South",
    "epsgFtUS": 32033,
    "baseProj4": "+proj=lcc +lat_0=31.8333333333333 +lon_0=-81 +lat_1=32.3333333333333 +lat_2=33.6666666666667 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD83_32134",
    "state": "South Dakota",
    "datum": "NAD83",
    "zoneName": "South Dakota North",
    "epsgM": 32134,
    "baseProj4": "+proj=lcc +lat_0=43.8333333333333 +lon_0=-100 +lat_1=45.6833333333333 +lat_2=44.4166666666667 +x_0=600000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 4457
  },
  {
    "id": "NAD83_32135",
    "state": "South Dakota",
    "datum": "NAD83",
    "zoneName": "South Dakota South",
    "epsgM": 32135,
    "baseProj4": "+proj=lcc +lat_0=42.3333333333333 +lon_0=-100.333333333333 +lat_1=44.4 +lat_2=42.8333333333333 +x_0=600000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 3455
  },
  {
    "id": "NAD27_32034",
    "state": "South Dakota",
    "datum": "NAD27",
    "zoneName": "South Dakota North",
    "epsgFtUS": 32034,
    "baseProj4": "+proj=lcc +lat_0=43.8333333333333 +lon_0=-100 +lat_1=44.4166666666667 +lat_2=45.6833333333333 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_32035",
    "state": "South Dakota",
    "datum": "NAD27",
    "zoneName": "South Dakota South",
    "epsgFtUS": 32035,
    "baseProj4": "+proj=lcc +lat_0=42.3333333333333 +lon_0=-100.333333333333 +lat_1=42.8333333333333 +lat_2=44.4 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD83_32136",
    "state": "Tennessee",
    "datum": "NAD83",
    "zoneName": "Tennessee",
    "epsgM": 32136,
    "baseProj4": "+proj=lcc +lat_0=34.3333333333333 +lon_0=-86 +lat_1=36.4166666666667 +lat_2=35.25 +x_0=600000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 2274
  },
  {
    "id": "NAD27_2204",
    "state": "Tennessee",
    "datum": "NAD27",
    "zoneName": "Tennessee",
    "epsgFtUS": 2204,
    "baseProj4": "+proj=lcc +lat_0=34.6666666666667 +lon_0=-86 +lat_1=35.25 +lat_2=36.4166666666667 +x_0=609601.219202438 +y_0=30480.0609601219 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD83_32139",
    "state": "Texas",
    "datum": "NAD83",
    "zoneName": "Texas Central",
    "epsgM": 32139,
    "baseProj4": "+proj=lcc +lat_0=29.6666666666667 +lon_0=-100.333333333333 +lat_1=31.8833333333333 +lat_2=30.1166666666667 +x_0=700000 +y_0=3000000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 2277
  },
  {
    "id": "NAD83_32137",
    "state": "Texas",
    "datum": "NAD83",
    "zoneName": "Texas North",
    "epsgM": 32137,
    "baseProj4": "+proj=lcc +lat_0=34 +lon_0=-101.5 +lat_1=36.1833333333333 +lat_2=34.65 +x_0=200000 +y_0=1000000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 2275
  },
  {
    "id": "NAD83_32138",
    "state": "Texas",
    "datum": "NAD83",
    "zoneName": "Texas North Central",
    "epsgM": 32138,
    "baseProj4": "+proj=lcc +lat_0=31.6666666666667 +lon_0=-98.5 +lat_1=33.9666666666667 +lat_2=32.1333333333333 +x_0=600000 +y_0=2000000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 2276
  },
  {
    "id": "NAD83_32141",
    "state": "Texas",
    "datum": "NAD83",
    "zoneName": "Texas South",
    "epsgM": 32141,
    "baseProj4": "+proj=lcc +lat_0=25.6666666666667 +lon_0=-98.5 +lat_1=27.8333333333333 +lat_2=26.1666666666667 +x_0=300000 +y_0=5000000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 2279
  },
  {
    "id": "NAD83_32140",
    "state": "Texas",
    "datum": "NAD83",
    "zoneName": "Texas South Central",
    "epsgM": 32140,
    "baseProj4": "+proj=lcc +lat_0=27.8333333333333 +lon_0=-99 +lat_1=30.2833333333333 +lat_2=28.3833333333333 +x_0=600000 +y_0=4000000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 2278
  },
  {
    "id": "NAD27_32039",
    "state": "Texas",
    "datum": "NAD27",
    "zoneName": "Texas Central",
    "epsgFtUS": 32039,
    "baseProj4": "+proj=lcc +lat_0=29.6666666666667 +lon_0=-100.333333333333 +lat_1=30.1166666666667 +lat_2=31.8833333333333 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_32037",
    "state": "Texas",
    "datum": "NAD27",
    "zoneName": "Texas North",
    "epsgFtUS": 32037,
    "baseProj4": "+proj=lcc +lat_0=34 +lon_0=-101.5 +lat_1=34.65 +lat_2=36.1833333333333 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_32038",
    "state": "Texas",
    "datum": "NAD27",
    "zoneName": "Texas North Central",
    "epsgFtUS": 32038,
    "baseProj4": "+proj=lcc +lat_0=31.6666666666667 +lon_0=-97.5 +lat_1=32.1333333333333 +lat_2=33.9666666666667 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_32041",
    "state": "Texas",
    "datum": "NAD27",
    "zoneName": "Texas South",
    "epsgFtUS": 32041,
    "baseProj4": "+proj=lcc +lat_0=25.6666666666667 +lon_0=-98.5 +lat_1=26.1666666666667 +lat_2=27.8333333333333 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_32040",
    "state": "Texas",
    "datum": "NAD27",
    "zoneName": "Texas South Central",
    "epsgFtUS": 32040,
    "baseProj4": "+proj=lcc +lat_0=27.8333333333333 +lon_0=-99 +lat_1=28.3833333333333 +lat_2=30.2833333333333 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD83_32143",
    "state": "Utah",
    "datum": "NAD83",
    "zoneName": "Utah Central",
    "epsgM": 32143,
    "baseProj4": "+proj=lcc +lat_0=38.3333333333333 +lon_0=-111.5 +lat_1=40.65 +lat_2=39.0166666666667 +x_0=500000 +y_0=2000000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 3566
  },
  {
    "id": "NAD83_32142",
    "state": "Utah",
    "datum": "NAD83",
    "zoneName": "Utah North",
    "epsgM": 32142,
    "baseProj4": "+proj=lcc +lat_0=40.3333333333333 +lon_0=-111.5 +lat_1=41.7833333333333 +lat_2=40.7166666666667 +x_0=500000 +y_0=1000000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 3560
  },
  {
    "id": "NAD83_32144",
    "state": "Utah",
    "datum": "NAD83",
    "zoneName": "Utah South",
    "epsgM": 32144,
    "baseProj4": "+proj=lcc +lat_0=36.6666666666667 +lon_0=-111.5 +lat_1=38.35 +lat_2=37.2166666666667 +x_0=500000 +y_0=3000000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 3567
  },
  {
    "id": "NAD27_32043",
    "state": "Utah",
    "datum": "NAD27",
    "zoneName": "Utah Central",
    "epsgFtUS": 32043,
    "baseProj4": "+proj=lcc +lat_0=38.3333333333333 +lon_0=-111.5 +lat_1=39.0166666666667 +lat_2=40.65 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_32042",
    "state": "Utah",
    "datum": "NAD27",
    "zoneName": "Utah North",
    "epsgFtUS": 32042,
    "baseProj4": "+proj=lcc +lat_0=40.3333333333333 +lon_0=-111.5 +lat_1=40.7166666666667 +lat_2=41.7833333333333 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_32044",
    "state": "Utah",
    "datum": "NAD27",
    "zoneName": "Utah South",
    "epsgFtUS": 32044,
    "baseProj4": "+proj=lcc +lat_0=36.6666666666667 +lon_0=-111.5 +lat_1=37.2166666666667 +lat_2=38.35 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD83_32145",
    "state": "Vermont",
    "datum": "NAD83",
    "zoneName": "Vermont",
    "epsgM": 32145,
    "baseProj4": "+proj=tmerc +lat_0=42.5 +lon_0=-72.5 +k=0.999964286 +x_0=500000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 5646
  },
  {
    "id": "NAD27_32045",
    "state": "Vermont",
    "datum": "NAD27",
    "zoneName": "Vermont",
    "epsgFtUS": 32045,
    "baseProj4": "+proj=tmerc +lat_0=42.5 +lon_0=-72.5 +k=0.999964286 +x_0=152400.30480061 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD83_32146",
    "state": "Virginia",
    "datum": "NAD83",
    "zoneName": "Virginia North",
    "epsgM": 32146,
    "baseProj4": "+proj=lcc +lat_0=37.6666666666667 +lon_0=-78.5 +lat_1=39.2 +lat_2=38.0333333333333 +x_0=3500000 +y_0=2000000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 2283
  },
  {
    "id": "NAD83_32147",
    "state": "Virginia",
    "datum": "NAD83",
    "zoneName": "Virginia South",
    "epsgM": 32147,
    "baseProj4": "+proj=lcc +lat_0=36.3333333333333 +lon_0=-78.5 +lat_1=37.9666666666667 +lat_2=36.7666666666667 +x_0=3500000 +y_0=1000000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 2284
  },
  {
    "id": "NAD27_32046",
    "state": "Virginia",
    "datum": "NAD27",
    "zoneName": "Virginia North",
    "epsgFtUS": 32046,
    "baseProj4": "+proj=lcc +lat_0=37.6666666666667 +lon_0=-78.5 +lat_1=38.0333333333333 +lat_2=39.2 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_32047",
    "state": "Virginia",
    "datum": "NAD27",
    "zoneName": "Virginia South",
    "epsgFtUS": 32047,
    "baseProj4": "+proj=lcc +lat_0=36.3333333333333 +lon_0=-78.5 +lat_1=36.7666666666667 +lat_2=37.9666666666667 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD83_32148",
    "state": "Washington",
    "datum": "NAD83",
    "zoneName": "Washington North",
    "epsgM": 32148,
    "baseProj4": "+proj=lcc +lat_0=47 +lon_0=-120.833333333333 +lat_1=48.7333333333333 +lat_2=47.5 +x_0=500000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 2285
  },
  {
    "id": "NAD83_32149",
    "state": "Washington",
    "datum": "NAD83",
    "zoneName": "Washington South",
    "epsgM": 32149,
    "baseProj4": "+proj=lcc +lat_0=45.3333333333333 +lon_0=-120.5 +lat_1=47.3333333333333 +lat_2=45.8333333333333 +x_0=500000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 2286
  },
  {
    "id": "NAD27_32048",
    "state": "Washington",
    "datum": "NAD27",
    "zoneName": "Washington North",
    "epsgFtUS": 32048,
    "baseProj4": "+proj=lcc +lat_0=47 +lon_0=-120.833333333333 +lat_1=47.5 +lat_2=48.7333333333333 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_32049",
    "state": "Washington",
    "datum": "NAD27",
    "zoneName": "Washington South",
    "epsgFtUS": 32049,
    "baseProj4": "+proj=lcc +lat_0=45.3333333333333 +lon_0=-120.5 +lat_1=45.8333333333333 +lat_2=47.3333333333333 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD83_32150",
    "state": "West Virginia",
    "datum": "NAD83",
    "zoneName": "West Virginia North",
    "epsgM": 32150,
    "baseProj4": "+proj=lcc +lat_0=38.5 +lon_0=-79.5 +lat_1=40.25 +lat_2=39 +x_0=600000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 26853
  },
  {
    "id": "NAD83_32151",
    "state": "West Virginia",
    "datum": "NAD83",
    "zoneName": "West Virginia South",
    "epsgM": 32151,
    "baseProj4": "+proj=lcc +lat_0=37 +lon_0=-81 +lat_1=38.8833333333333 +lat_2=37.4833333333333 +x_0=600000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 26854
  },
  {
    "id": "NAD27_32050",
    "state": "West Virginia",
    "datum": "NAD27",
    "zoneName": "West Virginia North",
    "epsgFtUS": 32050,
    "baseProj4": "+proj=lcc +lat_0=38.5 +lon_0=-79.5 +lat_1=39 +lat_2=40.25 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_32051",
    "state": "West Virginia",
    "datum": "NAD27",
    "zoneName": "West Virginia South",
    "epsgFtUS": 32051,
    "baseProj4": "+proj=lcc +lat_0=37 +lon_0=-81 +lat_1=37.4833333333333 +lat_2=38.8833333333333 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD83_32153",
    "state": "Wisconsin",
    "datum": "NAD83",
    "zoneName": "Wisconsin Central",
    "epsgM": 32153,
    "baseProj4": "+proj=lcc +lat_0=43.8333333333333 +lon_0=-90 +lat_1=45.5 +lat_2=44.25 +x_0=600000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 2288
  },
  {
    "id": "NAD83_32152",
    "state": "Wisconsin",
    "datum": "NAD83",
    "zoneName": "Wisconsin North",
    "epsgM": 32152,
    "baseProj4": "+proj=lcc +lat_0=45.1666666666667 +lon_0=-90 +lat_1=46.7666666666667 +lat_2=45.5666666666667 +x_0=600000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 2287
  },
  {
    "id": "NAD83_32154",
    "state": "Wisconsin",
    "datum": "NAD83",
    "zoneName": "Wisconsin South",
    "epsgM": 32154,
    "baseProj4": "+proj=lcc +lat_0=42 +lon_0=-90 +lat_1=44.0666666666667 +lat_2=42.7333333333333 +x_0=600000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 2289
  },
  {
    "id": "NAD27_32053",
    "state": "Wisconsin",
    "datum": "NAD27",
    "zoneName": "Wisconsin Central",
    "epsgFtUS": 32053,
    "baseProj4": "+proj=lcc +lat_0=43.8333333333333 +lon_0=-90 +lat_1=44.25 +lat_2=45.5 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_32052",
    "state": "Wisconsin",
    "datum": "NAD27",
    "zoneName": "Wisconsin North",
    "epsgFtUS": 32052,
    "baseProj4": "+proj=lcc +lat_0=45.1666666666667 +lon_0=-90 +lat_1=45.5666666666667 +lat_2=46.7666666666667 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_32054",
    "state": "Wisconsin",
    "datum": "NAD27",
    "zoneName": "Wisconsin South",
    "epsgFtUS": 32054,
    "baseProj4": "+proj=lcc +lat_0=42 +lon_0=-90 +lat_1=42.7333333333333 +lat_2=44.0666666666667 +x_0=609601.219202438 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD83_32155",
    "state": "Wyoming",
    "datum": "NAD83",
    "zoneName": "Wyoming East",
    "epsgM": 32155,
    "baseProj4": "+proj=tmerc +lat_0=40.5 +lon_0=-105.166666666667 +k=0.9999375 +x_0=200000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 3736
  },
  {
    "id": "NAD83_32156",
    "state": "Wyoming",
    "datum": "NAD83",
    "zoneName": "Wyoming East Central",
    "epsgM": 32156,
    "baseProj4": "+proj=tmerc +lat_0=40.5 +lon_0=-107.333333333333 +k=0.9999375 +x_0=400000 +y_0=100000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 3737
  },
  {
    "id": "NAD83_32159",
    "state": "Wyoming",
    "datum": "NAD83",
    "zoneName": "Wyoming Lambert",
    "epsgM": 32159,
    "baseProj4": "+proj=lcc +lat_0=41 +lon_0=-107.5 +lat_1=41 +lat_2=45 +x_0=500000 +y_0=200000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs"
  },
  {
    "id": "NAD83_32158",
    "state": "Wyoming",
    "datum": "NAD83",
    "zoneName": "Wyoming West",
    "epsgM": 32158,
    "baseProj4": "+proj=tmerc +lat_0=40.5 +lon_0=-110.083333333333 +k=0.9999375 +x_0=800000 +y_0=100000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 3739
  },
  {
    "id": "NAD83_32157",
    "state": "Wyoming",
    "datum": "NAD83",
    "zoneName": "Wyoming West Central",
    "epsgM": 32157,
    "baseProj4": "+proj=tmerc +lat_0=40.5 +lon_0=-108.75 +k=0.9999375 +x_0=600000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs",
    "epsgFtUS": 3738
  },
  {
    "id": "NAD27_32055",
    "state": "Wyoming",
    "datum": "NAD27",
    "zoneName": "Wyoming East",
    "epsgFtUS": 32055,
    "baseProj4": "+proj=tmerc +lat_0=40.6666666666667 +lon_0=-105.166666666667 +k=0.999941177 +x_0=152400.30480061 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_32056",
    "state": "Wyoming",
    "datum": "NAD27",
    "zoneName": "Wyoming East Central",
    "epsgFtUS": 32056,
    "baseProj4": "+proj=tmerc +lat_0=40.6666666666667 +lon_0=-107.333333333333 +k=0.999941177 +x_0=152400.30480061 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_32058",
    "state": "Wyoming",
    "datum": "NAD27",
    "zoneName": "Wyoming West",
    "epsgFtUS": 32058,
    "baseProj4": "+proj=tmerc +lat_0=40.6666666666667 +lon_0=-110.083333333333 +k=0.999941177 +x_0=152400.30480061 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  },
  {
    "id": "NAD27_32057",
    "state": "Wyoming",
    "datum": "NAD27",
    "zoneName": "Wyoming West Central",
    "epsgFtUS": 32057,
    "baseProj4": "+proj=tmerc +lat_0=40.6666666666667 +lon_0=-108.75 +k=0.999941177 +x_0=152400.30480061 +y_0=0 +ellps=clrk66 +towgs84=-8,160,176 +no_defs"
  }
];

export const US_STATE_NAMES: readonly string[] = Array.from(
  new Set(US_STATE_PLANE_ZONES.map((z) => z.state)),
).sort((a, b) => a.localeCompare(b));

export function getStatePlaneProj4(zone: StatePlaneZone, unit: StatePlaneUnit): string {
  return `${zone.baseProj4} +units=${unit === 'us-ft' ? 'us-ft' : 'm'}`;
}

export function getStatePlaneEpsg(zone: StatePlaneZone, unit: StatePlaneUnit): number | undefined {
  return unit === 'us-ft' ? zone.epsgFtUS : zone.epsgM;
}

export function getStatePlaneLabel(zone: StatePlaneZone, unit: StatePlaneUnit): string {
  const unitTag = unit === 'us-ft' ? 'ftUS' : 'm';
  const epsg = getStatePlaneEpsg(zone, unit);
  return epsg
    ? `${zone.datum} / ${zone.zoneName} (${unitTag}) [EPSG:${epsg}]`
    : `${zone.datum} / ${zone.zoneName} (${unitTag})`;
}

export function getStatePlaneZoneById(id: string): StatePlaneZone | undefined {
  return US_STATE_PLANE_ZONES.find((z) => z.id === id);
}

export function findStatePlaneByWkid(
  wkid: number,
): { zone: StatePlaneZone; unit: StatePlaneUnit } | null {
  for (const zone of US_STATE_PLANE_ZONES) {
    if (zone.epsgM === wkid) return { zone, unit: 'm' };
    if (zone.epsgFtUS === wkid) return { zone, unit: 'us-ft' };
  }
  return null;
}

/**
 * Find the closest US State Plane zone for a given WGS84 latitude/longitude and datum.
 */
export function findNearestStatePlaneZone(
  lat: number,
  lon: number,
  datum: StatePlaneDatum,
): StatePlaneZone {
  const candidates = US_STATE_PLANE_ZONES.filter((z) => z.datum === datum);
  let best = candidates[0];
  let bestDistSq = Infinity;

  for (const z of candidates) {
    const lonMatch = z.baseProj4.match(/\+lon_[0c]=([-\d.]+)/);
    const lat1Match = z.baseProj4.match(/\+lat_1=([-\d.]+)/);
    const lat2Match = z.baseProj4.match(/\+lat_2=([-\d.]+)/);
    const lat0Match = z.baseProj4.match(/\+lat_0=([-\d.]+)/);

    const refLon = lonMatch ? parseFloat(lonMatch[1]) : -98;
    let refLat = lat0Match ? parseFloat(lat0Match[1]) : 39;
    if (lat1Match && lat2Match) {
      refLat = (parseFloat(lat1Match[1]) + parseFloat(lat2Match[1])) / 2;
    } else if (lat0Match) {
      // TM zones put lat_0 near the southern edge of the zone; shift ~1.8 deg north for centroid
      refLat = parseFloat(lat0Match[1]) + 1.8;
    }

    const dLat = lat - refLat;
    const dLon = (lon - refLon) * Math.cos((lat * Math.PI) / 180);
    const distSq = dLat * dLat + dLon * dLon;
    if (distSq < bestDistSq) {
      bestDistSq = distSq;
      best = z;
    }
  }
  return best;
}
