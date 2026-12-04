/**
 * Canonical Machinery Category, Billing Unit, Machine-Specific Booking Particulars &
 * Service Time-Window Helpers shared cleanly across Farmer & Provider Portals.
 */

export const MACHINERY_CATEGORY_CONFIG = {
  drone: {
    id: 'drone',
    emoji: '🛸',
    labelKey: 'equipment_hub.cat_drone',
    defaultLabel: 'AI Spraying Drone',
    defaultUnit: 'tank',
    units: [
      { id: 'tank', labelKey: 'equipment_hub.unit_tanks', defaultLabel: 'Tanks', perKey: 'equipment_hub.per_tank', perDefault: 'Tank', min: 1, step: 1, defaultQty: 4, defaultRate: 450 },
      { id: 'acres', labelKey: 'equipment_hub.acres_unit', defaultLabel: 'Acres', perKey: 'equipment_hub.per_acre', perDefault: 'Acre', min: 0.5, step: 0.5, defaultQty: 2, defaultRate: 600 },
    ],
    supportsOperator: true,
    operatorLabelKey: 'equipment_hub.drone_pilot_included',
    operatorDefault: 'Include DGCA Certified Drone Pilot',
    supportsFuelToggle: false,
    supportsBatteryOption: true,
    primaryRateField: 'ratePerTank',
    secondaryRateField: 'ratePerAcre',
    primaryRateLabel: 'Rate per Tank (₹) *',
    secondaryRateLabel: 'Rate per Acre (₹) [Optional]',
    capacityPlaceholder: 'e.g. 16 Litre Tank',
    implementsPreset: ['16L Spray Tank', '10L Spray Tank', 'Granular Spreader', 'Extra Battery Pack'],
    specFields: [
      {
        key: 'tankCapacity',
        labelKey: 'equipment_hub.spec_tank_capacity',
        defaultLabel: 'Spray Tank Size',
        options: ['10 Litres Tank', '16 Litres Tank', '20 Litres Tank'],
      },
      {
        key: 'sprayMaterial',
        labelKey: 'equipment_hub.spec_chemical_type',
        defaultLabel: 'Chemical / Spray Purpose',
        options: [
          'Nano Urea / Foliar Micronutrients',
          'Pesticide / Insecticide Spray',
          'Fungicide Protection Spray',
          'Weedicide / Herbicide',
          'Granular Fertilizer Broadcast',
        ],
      },
      {
        key: 'waterSource',
        labelKey: 'equipment_hub.spec_water_source',
        defaultLabel: 'Water Supply at Plot',
        options: ['Farmer Provides Clean Water at Plot', 'Provider Brings Water Tanker'],
      },
      {
        key: 'fieldObstacles',
        labelKey: 'equipment_hub.spec_obstacles',
        defaultLabel: 'Field Obstacles Check',
        options: ['Open Clear Field (Best)', 'Some Trees / Bunds Nearby', 'Power Lines Nearby (Caution)'],
      },
    ],
  },
  tractor: {
    id: 'tractor',
    emoji: '🚜',
    labelKey: 'equipment_hub.cat_tractor',
    defaultLabel: 'Tractor & Implements',
    defaultUnit: 'acres',
    units: [
      { id: 'acres', labelKey: 'equipment_hub.acres_unit', defaultLabel: 'Acres', perKey: 'equipment_hub.per_acre', perDefault: 'Acre', min: 0.5, step: 0.5, defaultQty: 2, defaultRate: 1200 },
      { id: 'hours', labelKey: 'equipment_hub.hours_unit', defaultLabel: 'Hours', perKey: 'equipment_hub.per_hour', perDefault: 'hr', min: 1, step: 0.5, defaultQty: 3, defaultRate: 900 },
      { id: 'trip', labelKey: 'equipment_hub.unit_trips', defaultLabel: 'Trips', perKey: 'equipment_hub.per_trip', perDefault: 'Trip', min: 1, step: 1, defaultQty: 2, defaultRate: 700 },
    ],
    supportsOperator: true,
    operatorLabelKey: 'equipment_hub.driver_included',
    operatorDefault: 'Include Driver / Operator',
    supportsFuelToggle: true,
    primaryRateField: 'ratePerAcre',
    secondaryRateField: 'ratePerHour',
    primaryRateLabel: 'Rent per Acre (₹) *',
    secondaryRateLabel: 'Hourly Rate (₹) [Optional]',
    capacityPlaceholder: 'e.g. 50 HP 4WD',
    implementsPreset: ['Rotavator 6ft', 'Cultivator 9-Tyne', 'MB / Disc Plough', 'Laser Land Leveler', 'Cage Wheels', 'Seed Drill', 'Hydraulic Trolley'],
    specFields: [
      {
        key: 'passesCount',
        labelKey: 'equipment_hub.spec_passes',
        defaultLabel: 'Number of Passes / Rounds',
        options: ['1 Pass (Standard)', '2 Passes (Cross Ploughing)', 'Deep Primary Tillage'],
      },
      {
        key: 'soilCondition',
        labelKey: 'equipment_hub.spec_soil_condition',
        defaultLabel: 'Soil & Field Condition',
        options: ['Dry Fallow Soil', 'Hard Clay Soil', 'Wet / Flooded Paddy Field', 'Standing Stubble'],
      },
    ],
  },
  harvester: {
    id: 'harvester',
    emoji: '🌾',
    labelKey: 'equipment_hub.cat_harvester',
    defaultLabel: 'Combine Harvester',
    defaultUnit: 'acres',
    units: [
      { id: 'acres', labelKey: 'equipment_hub.acres_unit', defaultLabel: 'Acres', perKey: 'equipment_hub.per_acre', perDefault: 'Acre', min: 0.5, step: 0.5, defaultQty: 2.5, defaultRate: 2400 },
      { id: 'hours', labelKey: 'equipment_hub.hours_unit', defaultLabel: 'Hours', perKey: 'equipment_hub.per_hour', perDefault: 'hr', min: 1, step: 0.5, defaultQty: 3, defaultRate: 1800 },
    ],
    supportsOperator: true,
    operatorLabelKey: 'equipment_hub.harvester_operator_included',
    operatorDefault: 'Include Harvester Operator + Helper',
    supportsFuelToggle: true,
    primaryRateField: 'ratePerAcre',
    secondaryRateField: 'ratePerHour',
    primaryRateLabel: 'Harvest Rate per Acre (₹) *',
    secondaryRateLabel: 'Hourly Rate (₹) [Optional]',
    capacityPlaceholder: 'e.g. 75 HP Chain Track',
    implementsPreset: ['Chain Track (Wet Paddy)', 'Wheel Tyre Header', 'Straw Shredder / Baling', 'Maize Header'],
    specFields: [
      {
        key: 'targetCrop',
        labelKey: 'equipment_hub.spec_target_crop',
        defaultLabel: 'Crop to Harvest',
        options: ['Paddy / Rice', 'Wheat', 'Maize / Corn', 'Soybean / Pulses', 'Groundnut / Cotton'],
      },
      {
        key: 'cropStanding',
        labelKey: 'equipment_hub.spec_crop_standing',
        defaultLabel: 'Standing Crop Condition',
        options: ['Normal Standing Crop', 'Lodged / Rain-Fallen Crop', 'Wet Muddy Field (Chain Track Needed)'],
      },
      {
        key: 'grainHandling',
        labelKey: 'equipment_hub.spec_grain_handling',
        defaultLabel: 'Grain & Straw Output',
        options: ['Direct Trolley Unloading', 'Grain Bagging / Sacking', 'With Straw Baling / Shredding'],
      },
    ],
  },
  irrigation: {
    id: 'irrigation',
    emoji: '💧',
    labelKey: 'equipment_hub.cat_irrigation',
    defaultLabel: 'Irrigation Pump',
    defaultUnit: 'hours',
    units: [
      { id: 'hours', labelKey: 'equipment_hub.hours_unit', defaultLabel: 'Hours', perKey: 'equipment_hub.per_hour', perDefault: 'hr', min: 1, step: 1, defaultQty: 4, defaultRate: 300 },
      { id: 'day', labelKey: 'equipment_hub.unit_days', defaultLabel: 'Shifts/Days', perKey: 'equipment_hub.per_day', perDefault: 'Day', min: 1, step: 0.5, defaultQty: 1, defaultRate: 1500 },
    ],
    supportsOperator: true,
    operatorLabelKey: 'equipment_hub.pump_operator_included',
    operatorDefault: 'Include Pump Operator',
    supportsFuelToggle: 'diesel_only',
    primaryRateField: 'ratePerHour',
    secondaryRateField: 'dailyRate',
    primaryRateLabel: 'Hourly Pump Rate (₹) *',
    secondaryRateLabel: 'Full Day Shift Rate (₹) [Optional]',
    capacityPlaceholder: 'e.g. 10 HP High-Flow',
    implementsPreset: ['Solar / Electric Pump', 'Portable Diesel Pump', '200m Delivery Hose Pipe', 'Drip Fertigation Kit'],
    specFields: [
      {
        key: 'powerSource',
        labelKey: 'equipment_hub.spec_power_source',
        defaultLabel: 'Pump Power Type',
        options: ['Solar / Electric Submersible', 'Portable Diesel Engine Pump'],
      },
      {
        key: 'pipeSize',
        labelKey: 'equipment_hub.spec_pipe_size',
        defaultLabel: 'Outlet Pipe Size',
        options: ['3-Inch Pipe', '4-Inch Pipe', '6-Inch High-Flow'],
      },
      {
        key: 'deliveryHose',
        labelKey: 'equipment_hub.spec_delivery_hose',
        defaultLabel: 'Delivery Pipe Needed',
        options: ['Farmer Has Pipe', 'Bring 100m Delivery Pipe', 'Bring 200m+ Delivery Pipe'],
      },
    ],
  },
  sprayer: {
    id: 'sprayer',
    emoji: '🎒',
    labelKey: 'equipment_hub.cat_sprayer',
    defaultLabel: 'Boom / Power Sprayer',
    defaultUnit: 'tank',
    units: [
      { id: 'tank', labelKey: 'equipment_hub.unit_tanks', defaultLabel: 'Tanks', perKey: 'equipment_hub.per_tank', perDefault: 'Tank', min: 1, step: 1, defaultQty: 4, defaultRate: 250 },
      { id: 'acres', labelKey: 'equipment_hub.acres_unit', defaultLabel: 'Acres', perKey: 'equipment_hub.per_acre', perDefault: 'Acre', min: 0.5, step: 0.5, defaultQty: 2, defaultRate: 450 },
    ],
    supportsOperator: true,
    operatorLabelKey: 'equipment_hub.driver_included',
    operatorDefault: 'Include Spray Operator',
    supportsFuelToggle: false,
    primaryRateField: 'ratePerTank',
    secondaryRateField: 'ratePerAcre',
    primaryRateLabel: 'Rate per Tank (₹) *',
    secondaryRateLabel: 'Rate per Acre (₹) [Optional]',
    capacityPlaceholder: 'e.g. 200L Boom Drum',
    implementsPreset: ['200L Boom Drum', '400L Mounted Tank', '20L Power Knapsack', 'High-Pressure Orchard Gun'],
    specFields: [
      {
        key: 'tankCapacity',
        labelKey: 'equipment_hub.spec_tank_capacity',
        defaultLabel: 'Spray Tank Volume',
        options: ['20L Power Knapsack', '200L Tractor Boom Drum', '400L High-Capacity Tank'],
      },
      {
        key: 'sprayMaterial',
        labelKey: 'equipment_hub.spec_chemical_type',
        defaultLabel: 'Chemical / Spray Purpose',
        options: ['Pesticide Spray', 'Fungicide Spray', 'Weedicide Spray', 'Foliar Micronutrient'],
      },
      {
        key: 'waterSource',
        labelKey: 'equipment_hub.spec_water_source',
        defaultLabel: 'Water Availability',
        options: ['Farmer Provides Clean Water', 'Provider Brings Water Drum'],
      },
    ],
  },
  seeder: {
    id: 'seeder',
    emoji: '🌱',
    labelKey: 'equipment_hub.cat_seeder',
    defaultLabel: 'Seed Drill / Planter',
    defaultUnit: 'acres',
    units: [
      { id: 'acres', labelKey: 'equipment_hub.acres_unit', defaultLabel: 'Acres', perKey: 'equipment_hub.per_acre', perDefault: 'Acre', min: 0.5, step: 0.5, defaultQty: 2, defaultRate: 1100 },
      { id: 'hours', labelKey: 'equipment_hub.hours_unit', defaultLabel: 'Hours', perKey: 'equipment_hub.per_hour', perDefault: 'hr', min: 1, step: 0.5, defaultQty: 3, defaultRate: 850 },
    ],
    supportsOperator: true,
    operatorLabelKey: 'equipment_hub.driver_included',
    operatorDefault: 'Include Planter Operator',
    supportsFuelToggle: true,
    primaryRateField: 'ratePerAcre',
    secondaryRateField: 'ratePerHour',
    primaryRateLabel: 'Sowing Rate per Acre (₹) *',
    secondaryRateLabel: 'Hourly Rate (₹) [Optional]',
    capacityPlaceholder: 'e.g. 9-Row Multi-Crop Planter',
    implementsPreset: ['9-Row Zero-Till Seed Drill', 'Paddy Drum Seeder', 'Raised Bed Planter', 'Fertilizer Co-Sowing Box'],
    specFields: [
      {
        key: 'targetCrop',
        labelKey: 'equipment_hub.spec_sowing_crop',
        defaultLabel: 'Crop / Seed Type',
        options: ['Paddy Drum Seeding', 'Maize / Corn Planter', 'Groundnut / Cotton', 'Soybean / Pulses', 'Wheat Zero-Till'],
      },
      {
        key: 'rowSpacing',
        labelKey: 'equipment_hub.spec_row_spacing',
        defaultLabel: 'Row Spacing',
        options: ['Standard Narrow Rows', 'Medium Spacing (30-45 cm)', 'Wide Ridge & Furrow'],
      },
      {
        key: 'soilCondition',
        labelKey: 'equipment_hub.spec_soil_condition',
        defaultLabel: 'Seedbed Condition',
        options: ['Fine Prepared Seedbed', 'Zero-Till Standing Stubble', 'Raised Bed Moisture'],
      },
    ],
  },
};

export function resolveMachineCategory(item = {}) {
  const cat = String(item?.category || '').toLowerCase().trim();
  const title = String(item?.title || item?.equipmentTitle || item?.equipmentName || '').toLowerCase();
  if (cat === 'drone' || title.includes('drone') || title.includes('agras')) return 'drone';
  if (cat === 'harvester' || title.includes('harvester') || title.includes('combine') || title.includes('cutter')) return 'harvester';
  if (cat === 'irrigation' || cat === 'pump' || title.includes('pump') || title.includes('irrigation')) return 'irrigation';
  if (cat === 'sprayer' || title.includes('sprayer') || title.includes('boom')) return 'sprayer';
  if (cat === 'seeder' || cat === 'planter' || title.includes('seed drill') || title.includes('planter')) return 'seeder';
  return 'tractor';
}

export function getMachineConfig(item = {}) {
  return MACHINERY_CATEGORY_CONFIG[resolveMachineCategory(item)] || MACHINERY_CATEGORY_CONFIG.tractor;
}

export function getUnitRateForMachine(item = {}, unitId = '') {
  const cfg = getMachineConfig(item);
  const unit = unitId || item?.primaryUnit || cfg.defaultUnit;
  if (unit === 'tank') return Number(item?.ratePerTank) || Number(item?.ratePerAcre) || Number(item?.ratePerHour) || 450;
  if (unit === 'trip') return Number(item?.ratePerTrip) || Number(item?.ratePerHour) || Number(item?.ratePerAcre) || 700;
  if (unit === 'day') return Number(item?.dailyRate) || Number(item?.ratePerDay) || ((Number(item?.ratePerHour) || 300) * 6);
  if (unit === 'hours') return Number(item?.ratePerHour) || Number(item?.hourlyRate) || Math.round((Number(item?.ratePerAcre) || 1200) * 0.8);
  return Number(item?.ratePerAcre) || Number(item?.ratePerHour) || Number(item?.hourlyRate) || 1200;
}

export function getMachinePrimaryRate(item = {}) {
  const cfg = getMachineConfig(item);
  const preferredUnit = item?.primaryUnit || (
    cfg.id === 'drone' && Number(item?.ratePerTank) > 0
      ? 'tank'
      : cfg.id === 'irrigation' && Number(item?.ratePerHour || item?.hourlyRate) > 0
      ? 'hours'
      : Number(item?.ratePerAcre) > 0
      ? 'acres'
      : cfg.defaultUnit
  );
  const unitMeta = cfg.units.find(u => u.id === preferredUnit) || cfg.units[0];
  return {
    rate: getUnitRateForMachine(item, unitMeta.id),
    unitId: unitMeta.id,
    unitMeta,
  };
}

export function getBookingQuantityAndUnit(booking = {}) {
  const qty = Number(booking?.quantity ?? booking?.acres ?? booking?.acreage ?? 1) || 1;
  const rawMode = String(booking?.unitMode || 'acres').toLowerCase();
  if (rawMode === 'tank' || rawMode === 'tanks') return { qty, unitMode: 'tank', defaultLabel: qty === 1 ? 'Tank' : 'Tanks', key: 'equipment_hub.unit_tanks' };
  if (rawMode === 'hours' || rawMode === 'hour' || rawMode === 'hr') return { qty, unitMode: 'hours', defaultLabel: qty === 1 ? 'Hour' : 'Hours', key: 'equipment_hub.hours_unit' };
  if (rawMode === 'trip' || rawMode === 'trips') return { qty, unitMode: 'trip', defaultLabel: qty === 1 ? 'Trip' : 'Trips', key: 'equipment_hub.unit_trips' };
  if (rawMode === 'day' || rawMode === 'days' || rawMode === 'shift') return { qty, unitMode: 'day', defaultLabel: qty === 1 ? 'Day' : 'Days', key: 'equipment_hub.unit_days' };
  return { qty, unitMode: 'acres', defaultLabel: 'Acres', key: 'equipment_hub.acres_unit' };
}

export function formatBookingScope(booking = {}, t) {
  const { qty, defaultLabel, key } = getBookingQuantityAndUnit(booking);
  const label = typeof t === 'function' ? t(key, defaultLabel) : defaultLabel;
  return `${qty} ${label}`;
}

export function formatMachineSpecsList(booking = {}) {
  const specs = booking?.machineSpecs;
  if (!specs || typeof specs !== 'object') return [];
  const entries = [];
  if (specs.tankCapacity) entries.push(specs.tankCapacity);
  if (specs.sprayMaterial) entries.push(specs.sprayMaterial);
  if (specs.targetCrop) entries.push(specs.targetCrop);
  if (specs.cropStanding) entries.push(specs.cropStanding);
  if (specs.grainHandling) entries.push(specs.grainHandling);
  if (specs.passesCount) entries.push(specs.passesCount);
  if (specs.soilCondition) entries.push(specs.soilCondition);
  if (specs.powerSource) entries.push(specs.powerSource);
  if (specs.pipeSize) entries.push(specs.pipeSize);
  if (specs.deliveryHose) entries.push(specs.deliveryHose);
  if (specs.rowSpacing) entries.push(specs.rowSpacing);
  if (specs.waterSource) entries.push(specs.waterSource);
  if (specs.fieldObstacles && !specs.fieldObstacles.startsWith('Open Clear')) entries.push(specs.fieldObstacles);
  if (specs.extraBatteries) entries.push('Extra Battery Swap');
  return entries.filter(Boolean);
}

export function formatTime24To12(timeStr = '') {
  const clean = String(timeStr || '').trim();
  const match = clean.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return clean;
  let h = parseInt(match[1], 10);
  const m = match[2];
  const suffix = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${h}:${m} ${suffix}`;
}

export function formatTimeWindow(startTime = '', endTime = '') {
  if (!startTime || !endTime) return '';
  return `${formatTime24To12(startTime)} – ${formatTime24To12(endTime)}`;
}

export function getDefaultTimeWindowForSlot(slotText = '') {
  const s = String(slotText || '').toLowerCase();
  if (s.includes('afternoon') || s.includes('evening') || s.includes('2:00 pm')) {
    return { startTime: '14:00', endTime: '16:00' };
  }
  if (s.includes('full day') || s.includes('8:00 am')) {
    return { startTime: '08:00', endTime: '17:00' };
  }
  return { startTime: '06:00', endTime: '09:00' };
}
