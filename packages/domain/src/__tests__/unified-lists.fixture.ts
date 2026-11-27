// Generated from docs/data/reference/*-lists.csv (unified template v1 Lists). Test data only.
// Material items: only those used by the MS template sample.

/** [category, group, group code, default discipline] */
// prettier-ignore
export const CATEGORIES: readonly (readonly [string, string, string, string])[] = [
  ['0.01 Site Logistics & Temporary Works', '0. General & Preliminaries', 'G', 'GEN'],
  ['0.02 Coordination & General Drawings', '0. General & Preliminaries', 'G', 'GEN'],
  ['0.03 Demolition & Alterations', '0. General & Preliminaries', 'G', 'GEN'],
  ['1.01 Earthworks & Site Preparation', '1. Structure', 'S', 'STR'],
  ['1.02 Piling & Foundations', '1. Structure', 'S', 'STR'],
  ['1.03 Substructure Waterproofing', '1. Structure', 'S', 'STR'],
  ['1.04 Concrete Works', '1. Structure', 'S', 'STR'],
  ['1.05 Reinforcement', '1. Structure', 'S', 'STR'],
  ['1.06 Post-Tensioning', '1. Structure', 'S', 'STR'],
  ['1.07 Formwork', '1. Structure', 'S', 'STR'],
  ['1.08 Precast Concrete', '1. Structure', 'S', 'STR'],
  ['1.09 Structural Steel', '1. Structure', 'S', 'STR'],
  ['1.10 Masonry & Blockwork', '1. Structure', 'S', 'STR'],
  ['2.01 Curtain Wall, Windows & Glazing', '2. Facade & Envelope', 'F', 'FAC'],
  ['2.02 External Cladding', '2. Facade & Envelope', 'F', 'FAC'],
  ['2.03 Louvers, Screens & Fins', '2. Facade & Envelope', 'F', 'FAC'],
  ['2.04 External Balustrades & Railings', '2. Facade & Envelope', 'F', 'FAC'],
  ['2.05 Canopies, Pergolas & Trellis', '2. Facade & Envelope', 'F', 'FAC'],
  ['2.06 External Wall Finishes & Insulation', '2. Facade & Envelope', 'F', 'FAC'],
  ['2.07 Roofing & Roof Waterproofing', '2. Facade & Envelope', 'F', 'FAC'],
  ['2.08 Facade Access & Safety', '2. Facade & Envelope', 'F', 'FAC'],
  ['2.09 Facade Joints & Sealants', '2. Facade & Envelope', 'F', 'FAC'],
  ['3.01 Partitions', '3. Fit-out & ID', 'I', 'ARC'],
  ['3.02 Screed, Waterproofing & Floor Build-up', '3. Fit-out & ID', 'I', 'ARC'],
  ['3.03 Internal Plaster & Wall Finishes', '3. Fit-out & ID', 'I', 'ARC'],
  ['3.04 Tiling', '3. Fit-out & ID', 'I', 'ARC'],
  ['3.05 Stone & Solid Surface', '3. Fit-out & ID', 'I', 'ARC'],
  ['3.06 Special Flooring', '3. Fit-out & ID', 'I', 'ARC'],
  ['3.07 Ceilings', '3. Fit-out & ID', 'I', 'ARC'],
  ['3.08 Doors & Ironmongery', '3. Fit-out & ID', 'I', 'ARC'],
  ['3.09 Joinery', '3. Fit-out & ID', 'I', 'ID'],
  ['3.10 Internal Metalwork & Railings', '3. Fit-out & ID', 'I', 'ARC'],
  ['3.11 Bathroom Fit-out', '3. Fit-out & ID', 'I', 'ARC'],
  ['3.12 Wellness Rooms', '3. Fit-out & ID', 'I', 'ARC'],
  ['3.13 FF&E and Furnishings', '3. Fit-out & ID', 'I', 'ID'],
  ['3.14 Signage & Wayfinding', '3. Fit-out & ID', 'I', 'ID'],
  ['3.15 Fire Stopping & Acoustics', '3. Fit-out & ID', 'I', 'ARC'],
  ['4.01 Vertical Transportation', '4. Specialist Systems', 'V', 'VT'],
  ['4.02 Specialist Equipment', '4. Specialist Systems', 'V', 'ARC'],
  ['5.01 Infrastructure & Utilities', '5. Landscape & External Works', 'L', 'CIV'],
  ['5.02 Boundary Walls, Fences & Gates', '5. Landscape & External Works', 'L', 'LAN'],
  ['5.03 Hardscape', '5. Landscape & External Works', 'L', 'LAN'],
  ['5.04 Softscape', '5. Landscape & External Works', 'L', 'LAN'],
  ['5.05 Irrigation', '5. Landscape & External Works', 'L', 'LAN'],
  ['5.06 Pools & Water Features', '5. Landscape & External Works', 'L', 'LAN'],
  ['5.07 Site Furniture & Shade', '5. Landscape & External Works', 'L', 'LAN'],
];

/** [code, description, next action] */
// prettier-ignore
export const STATUS_LIST: readonly (readonly [string, string, string])[] = [
  ['A', 'Approved', 'Proceed'],
  ['B', 'Approved as Noted', 'Proceed – incorporate comments / issue clear copy'],
  ['C', 'Revise & Resubmit', 'Contractor to resubmit'],
  ['D', 'Rejected', 'Contractor to resubmit'],
  ['E', 'For Information / Record', 'Closed'],
  ['TR', 'Terminated / Cancelled', 'Closed'],
  ['UR', 'Under Review', 'Awaiting consultant'],
  ['NS', 'Not Submitted (Planned)', 'Contractor to submit'],
];

/** [code, name] */
// prettier-ignore
export const DISCIPLINES: readonly (readonly [string, string])[] = [
  ['GEN', 'General / Project-wide'],
  ['STR', 'Structural'],
  ['CIV', 'Civil & Infrastructure'],
  ['ARC', 'Architectural'],
  ['FAC', 'Facade'],
  ['ID', 'Interior Design'],
  ['VT', 'Vertical Transportation'],
  ['LAN', 'Landscape'],
];

/** [material item, category] */
// prettier-ignore
export const MATERIAL_ITEMS: readonly (readonly [string, string])[] = [
  ['Project Signboard', '0.01 Site Logistics & Temporary Works'],
  ['Tower Crane / Hoist / Placing Boom', '0.01 Site Logistics & Temporary Works'],
  ['Temporary Protection & Segregation', '0.03 Demolition & Alterations'],
  ['Shoring & Excavation Support', '1.01 Earthworks & Site Preparation'],
  ['Cementitious / Crystalline Waterproofing', '1.03 Substructure Waterproofing'],
  ['Damp-Proof Course', '1.03 Substructure Waterproofing'],
  ['Water Tanks', '1.04 Concrete Works'],
  ['PT Strands, Anchorages & Ducts', '1.06 Post-Tensioning'],
  ['Steel Paint, Galvanizing & Fireproofing', '1.09 Structural Steel'],
  ['Block Mortar & Adhesive', '1.10 Masonry & Blockwork'],
  ['Lightweight Panel (Easy Panel)', '1.10 Masonry & Blockwork'],
  ['Automatic & Revolving Doors', '2.01 Curtain Wall, Windows & Glazing'],
  ['Metal / ACP Cladding', '2.02 External Cladding'],
  ['Tile / Porcelain Cladding (External)', '2.02 External Cladding'],
  ['Metal Balustrade & Handrail (External)', '2.04 External Balustrades & Railings'],
  ['Entrance / Aluminium Canopy', '2.05 Canopies, Pergolas & Trellis'],
  ['Roof Screed & Protection', '2.07 Roofing & Roof Waterproofing'],
  ['Roof Access Hatches', '2.08 Facade Access & Safety'],
  ['Floor Screed', '3.02 Screed, Waterproofing & Floor Build-up'],
  ['Joint Filler & Movement Joints', '3.02 Screed, Waterproofing & Floor Build-up'],
  ['Tile Adhesive & Grout', '3.04 Tiling'],
  ['Metal / Baffle Ceiling', '3.07 Ceilings'],
  ['Soffit Thermal Insulation', '3.07 Ceilings'],
  ['Counters & Shelving', '3.09 Joinery'],
  ['Curtains, Blinds & Pelmets', '3.13 FF&E and Furnishings'],
  ['Appliances', '3.13 FF&E and Furnishings'],
  ['External & Illuminated Signage', '3.14 Signage & Wayfinding'],
  ['Lift Finishes & Lobby', '4.01 Vertical Transportation'],
  ['External Manholes & Chambers', '5.01 Infrastructure & Utilities'],
  ['Fence & Gates', '5.02 Boundary Walls, Fences & Gates'],
  ['Pool Safety Fence', '5.02 Boundary Walls, Fences & Gates'],
  ['Soil Mix, Compost & Fertilizer', '5.04 Softscape'],
  ['Irrigation Pipes & Drippers', '5.05 Irrigation'],
  ['Valves & Controllers', '5.05 Irrigation'],
  ['Pool Equipment & Filtration', '5.06 Pools & Water Features'],
];

// prettier-ignore
export const LOCATIONS = {
  location1: ['Project-wide', 'P01', 'P02', 'P03 – External'],
  location2: ['Project-wide', 'Tower A', 'Tower B', 'Podium', 'External Works'],
  location3: ['General / ALL', 'Zone-01 / B02-GF', 'Zone-02 / L01-L10', 'Core / L11-L20', 'Zone-03 / RF', 'North Elevation / L01-L20', 'South Elevation / L01-L20', 'Roof / RF', 'Typical / L04-L20', 'Lobby / GF', 'Amenity / L03', 'Apartments / L21-L30', 'Cores 1-2 / ALL', 'Pool Deck / PD', 'Landscape / GF', 'Entrance Plaza / GF'],
};
