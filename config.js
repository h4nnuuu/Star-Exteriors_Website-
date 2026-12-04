/**
 * STAR EXTERIORS — Site Configuration & Verified Asset Manifest
 * Update business contact details, enquiryEndpoint, and service/project
 * approvals here without modifying application code.
 */
window.STAR_CONFIG = {
  brand: {
    name: "STAR EXTERIORS",
    legalName: "Star Aluminium Glass Works",
    city: "Vijayawada",
    state: "Andhra Pradesh",
    country: "India",
    domain: "https://starexteriors.in/"
  },

  intro: {
    desktopVideo: "assets/video/intro-desktop.mp4",
    mobileVideo: "assets/video/intro-mobile.mp4",
    desktopFallbackPath: "assets/frames/intro-desktop/",
    mobileFallbackPath: "assets/frames/intro-mobile/",
    fallbackCount: 57,
    fps: 30,
    transitionMs: 350,
    startTimeoutMs: 3500
  },

  enquiryPopup: {
    delayMs: 7000,
    sessionKey: "star_enquiry_popup_seen",
    warrantyPoster: "assets/warranty-poster.webp",
    purposes: [
      "Structural Glazing / Glass Elevation",
      "Aluminium Fixed Windows",
      "Aluminium Sliding Windows",
      "Aluminium Doors",
      "Glass Partitions",
      "ACP Cladding",
      "Toughened Glass Doors",
      "Glass Railings",
      "Commercial Exterior Works",
      "Residential Exterior Works",
      "Repair and Maintenance",
      "Other Requirements"
    ]
  },

  // Actual counts, paths, dimensions, and posters from assets/manifest.json
  sequences: {
    hero: {
      count: 548,
      desktopPath: "assets/frames/hero/",
      mobilePath: "assets/frames/hero-mobile/",
      desktopWidth: 1600,
      desktopHeightPx: 900,
      mobileWidth: 960,
      mobileHeightPx: 540,
      poster: "assets/frames/hero/frame_0001.webp",
      mobilePoster: "assets/frames/hero-mobile/frame_0001.webp",
      desktopHeight: "750vh",
      mobileHeight: "750vh"
    },
    dismantle: {
      count: 179,
      desktopPath: "assets/frames/dismantle/",
      mobilePath: "assets/frames/dismantle-mobile/",
      desktopWidth: 1600,
      desktopHeightPx: 900,
      mobileWidth: 960,
      mobileHeightPx: 540,
      poster: "assets/frames/dismantle/frame_0001.webp",
      mobilePoster: "assets/frames/dismantle-mobile/frame_0001.webp",
      desktopHeight: "300vh",
      mobileHeight: "200vh"
    }
  },

  // Business Impact in Numbers statistics configuration
  impactStatistics: [
    {
      id: "projects",
      targetValue: 10000,
      displayFormat: "compact", // e.g., 10K+
      suffix: "+",
      label: "Projects & Installations",
      strokeRatio: 0.92 // Decorative ring progress percentage (0 to 1)
    },
    {
      id: "experience",
      targetValue: 15,
      displayFormat: "standard", // e.g., 15+
      suffix: "+",
      label: "Years of Experience",
      strokeRatio: 0.85
    },
    {
      id: "customers",
      targetValue: 1000,
      displayFormat: "thousands", // e.g., 1,000s
      suffix: "s",
      label: "Customers Served",
      strokeRatio: 0.88
    },
    {
      id: "reviews",
      targetValue: 100,
      displayFormat: "standard", // e.g., 100+
      suffix: "+",
      label: "Google Reviews",
      strokeRatio: 0.95
    }
  ],

  // Coordinates (% of stage) aligned to exploded components in dismantle/frame_0179.webp
  dismantleCallouts: [
    {
      id: "frame",
      label: "ALUMINIUM FRAME",
      detail: "Profile and finish",
      x: 28,
      y: 14
    },
    {
      id: "glass",
      label: "GLASS",
      detail: "Colour and reflection",
      x: 73,
      y: 44
    },
    {
      id: "gasket",
      label: "GASKET",
      detail: "Glazing interface",
      x: 81,
      y: 65
    },
    {
      id: "bead",
      label: "GLAZING BEAD",
      detail: "Retention detail",
      x: 86,
      y: 20
    }
  ],

  // Confirmed core services are enabled; set confirmed: true on 04 & 05 once owner approves scope.
  services: [
    {
      id: "elevations",
      number: "01",
      title: "Glass Elevations",
      description: "Reflective architectural frontage engineered for commercial and residential facades with clean structural mullions.",
      image: "assets/services/elevations.webp",
      alt: "Conceptual architectural render of a sapphire reflective glass elevation",
      confirmed: true
    },
    {
      id: "fixed-windows",
      number: "02",
      title: "Aluminium Fixed Windows",
      description: "Clean framing and glazing with slim aluminium sightlines, weather-sealed gaskets, and crisp perimeter retention.",
      image: "assets/services/fixed-windows.webp",
      alt: "Conceptual render of an aluminium fixed window with sapphire-tinted glass",
      confirmed: true
    },
    {
      id: "partitions",
      number: "03",
      title: "Glass Partitions",
      description: "Light-filled interior spaces divided with precision aluminium-framed acoustic and clear glass partitions.",
      image: "assets/services/partitions.webp",
      alt: "Conceptual render of interior office glass partitions with dark aluminium frames",
      confirmed: true
    },
    {
      id: "cladding",
      number: "04",
      title: "ACP Cladding",
      description: "Modern facade finishes with precision-routed aluminium composite panels and clean shadow-gap joints.",
      image: "assets/services/cladding.webp",
      alt: "Conceptual render of a commercial facade with aluminium composite panel cladding",
      confirmed: true
    },
    {
      id: "doors-railings",
      number: "05",
      title: "Glass Doors & Railings",
      description: "Glass architectural details for entrances, staircases, and balconies with clean hardware integration.",
      image: "assets/services/doors-railings.webp",
      alt: "Conceptual render of frameless glass entrance doors and glass balcony railing",
      confirmed: false
    }
  ],

  // Illustrative enquiry preferences only — does not imply stock or exact colour match
  tintPreferences: [
    { name: "Sapphire Blue", hex: "#2764A8" },
    { name: "Clear", hex: "#CFE3FF" },
    { name: "Grey", hex: "#5A626D" },
    { name: "Bronze", hex: "#6B5744" },
    { name: "Green", hex: "#2E5E4E" }
  ],

  // Leave empty until verified client installation photos are supplied & approved.
  // When populated, Section 6 switches from Concept Gallery to Selected Installations.
  projects: [],

  // Shown only while projects[] is empty; clearly labelled as conceptual visualizations.
  conceptGallery: [
    {
      title: "Sapphire Curtain Elevation",
      caption: "Concept visualization — reflective sapphire glazing over concrete structure.",
      image: "assets/services/elevations.webp",
      alt: "Concept visualization of a sapphire glass commercial elevation"
    },
    {
      title: "Slim-Profile Fixed Window",
      caption: "Concept visualization — dark anodized aluminium framing with deep tint.",
      image: "assets/services/fixed-windows.webp",
      alt: "Concept visualization of an aluminium fixed window"
    },
    {
      title: "Interior Glazed Partition",
      caption: "Concept visualization — daylight-preserving office partition system.",
      image: "assets/services/partitions.webp",
      alt: "Concept visualization of interior aluminium glass partitions"
    }
  ],

  // Verified Google Business Profile contact channels
  contact: {
    address: "41-1/18-1, NH 16 Service Rd, beside Union Bank Of India, Chowdary Peta, Balaji Nagar, Krishna Lanka, Vijayawada, Andhra Pradesh 520013",
    phone: "+919290338786",
    phoneDisplay: "092903 38786",
    whatsapp: "919290338786",
    hours: "Open · Closes 10 PM",
    rating: "4.9",
    reviewCount: "100",
    reviewsUrl: "https://www.google.com/search?q=Star+Aluminium+Glass+Works",
    email: "",            // Add verified business email if available
    mapUrl: "https://www.google.com/maps?cid=14802581579877989944",
    enquiryEndpoint: "/api/enquiry",
    supportsFileUpload: false
  }
};
