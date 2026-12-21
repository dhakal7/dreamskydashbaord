var e=`<!DOCTYPE html>
<html lang="en" class="scroll-smooth">
<head>
    <base href="/" />
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Our Mission & Vision — DreamSky Education Consultancy</title>
    
    <!-- Meta Description & SEO -->
    <meta name="description" content="Discover DreamSky Education Consultancy's Mission, Vision, and the Six Core Values that define our commitment to empowering students across Nepal for study abroad." />
    
    <!-- Google Fonts & Font Awesome Icons -->
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:ital,wght@0,300;0,400;0,500;0,600;0,700;0,800;1,400&family=Inter:wght@300;400;500;600;700&display=swap" rel="stylesheet" />
    <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.0/css/all.min.css" />
    
    <!-- Tailwind CSS (CDN) -->
    <script src="https://cdn.tailwindcss.com"><\/script>
    <script>
        tailwind.config = {
            theme: {
                extend: {
                    fontFamily: { 
                        'sans': ['"Plus Jakarta Sans"', 'Inter', 'sans-serif'],
                        'jakarta': ['"Plus Jakarta Sans"', 'sans-serif'],
                        'inter': ['Inter', 'sans-serif']
                    },
                    colors: {
                        navy: '#0A0A0A',
                        redAccent: '#DC2626',
                        redAccentDark: '#B91C1C',
                        grayBg: '#F8FAFC',
                        cardBg: '#FFFFFF',
                        darkCard: '#141414',
                    },
                    borderRadius: { 'xl': '20px', '2xl': '24px', '3xl': '32px' },
                    boxShadow: {
                        'soft': '0 10px 40px rgba(0,0,0,0.04)',
                        'glow': '0 12px 40px rgba(220,38,38,0.18)',
                        'glow-lg': '0 20px 60px rgba(220,38,38,0.25)',
                        'glass': '0 8px 32px rgba(0,0,0,0.04)',
                        'premium': '0 20px 60px rgba(0,0,0,0.08)',
                    }
                }
            }
        }
    <\/script>
    
    <style>
        body {
            font-family: 'Plus Jakarta Sans', sans-serif;
            color: #374151;
            -webkit-font-smoothing: antialiased;
        }
        h1, h2, h3, h4, h5, h6 {
            font-family: 'Plus Jakarta Sans', sans-serif;
            color: #0A0A0A;
        }

        /* --- Header & Glass Navigation --- */
        .glass-nav {
            background: rgba(255, 255, 255, 0.95);
            backdrop-filter: blur(20px);
            -webkit-backdrop-filter: blur(20px);
            border-bottom: 1px solid rgba(229, 231, 235, 0.8);
            box-shadow: 0 4px 25px rgba(0, 0, 0, 0.04);
            transition: all 0.4s cubic-bezier(0.23, 1, 0.32, 1);
        }
        .glass-nav .nav-logo-text {
            color: #0A0A0A;
            transition: color 0.4s ease;
        }
        .glass-nav .nav-link {
            position: relative;
            font-weight: 500;
            color: #374151;
            transition: color 0.3s ease;
        }
        .glass-nav .nav-link::after {
            content: '';
            position: absolute;
            bottom: -4px;
            left: 0;
            width: 0;
            height: 2px;
            background: #DC2626;
            border-radius: 4px;
            transition: width 0.3s cubic-bezier(0.25, 0.46, 0.45, 0.94);
        }
        .glass-nav .nav-link:hover {
            color: #DC2626;
        }
        .glass-nav .nav-link:hover::after {
            width: 100%;
        }
        .glass-nav .nav-login-btn {
            background: #F3F4F6;
            border: 1px solid #E5E7EB;
            color: #1F2937;
            transition: all 0.3s ease;
        }
        .glass-nav .nav-login-btn:hover {
            background: #FEF2F2;
            border-color: #FECDD3;
            color: #DC2626;
            transform: translateY(-1px);
        }
        .glass-nav.scrolled .nav-login-btn {
            background: #F3F4F6;
            border-color: #E5E7EB;
            color: #1F2937;
        }
        .glass-nav.scrolled .nav-login-btn:hover {
            background: #FEF2F2;
            border-color: #FECDD3;
            color: #DC2626;
        }

        .glass-nav .nav-cta-btn {
            background: #DC2626;
            color: #FFFFFF;
            box-shadow: 0 4px 20px rgba(220, 38, 38, 0.35);
            transition: all 0.3s ease;
        }
        .glass-nav .nav-cta-btn:hover {
            background: #B91C1C;
            transform: translateY(-1px);
        }

        /* --- Mobile Navigation Drawer --- */
        .mobile-menu {
            position: fixed;
            top: 0;
            right: -100%;
            width: 100%;
            max-width: 380px;
            height: 100vh;
            background: #FFFFFF;
            padding: 90px 28px 40px;
            transition: right 0.4s cubic-bezier(0.23, 1, 0.32, 1);
            box-shadow: -10px 0 60px rgba(0, 0, 0, 0.10);
            overflow-y: auto;
            z-index: 1000;
        }
        .mobile-menu.open { right: 0; }
        .mobile-overlay {
            position: fixed;
            inset: 0;
            background: rgba(0, 0, 0, 0.50);
            backdrop-filter: blur(4px);
            opacity: 0;
            pointer-events: none;
            transition: opacity 0.4s ease;
            z-index: 999;
        }
        .mobile-overlay.active {
            opacity: 1;
            pointer-events: all;
        }

        .purpose-card {
            background: #FFFFFF;
            border-radius: 32px;
            border: 1px solid rgba(241, 245, 249, 1);
            box-shadow: 0 20px 45px rgba(225, 29, 72, 0.05);
            transition: all 0.4s cubic-bezier(0.16, 1, 0.3, 1);
        }
        .purpose-card:hover {
            transform: translateY(-6px);
            box-shadow: 0 35px 70px rgba(225, 29, 72, 0.14);
            border-color: rgba(254, 202, 202, 0.9);
        }

        .value-card-large {
            background: #FFFFFF;
            border-radius: 28px;
            border: 1px solid #F1F5F9;
            padding: 36px;
            transition: all 0.35s cubic-bezier(0.16, 1, 0.3, 1);
            box-shadow: 0 12px 35px rgba(0, 0, 0, 0.04);
        }
        .value-card-large:hover {
            transform: translateY(-6px);
            box-shadow: 0 30px 60px rgba(225, 29, 72, 0.12);
            border-color: rgba(225, 29, 72, 0.3);
        }

        /* Custom Scrollbars */
        ::-webkit-scrollbar { width: 7px; }
        ::-webkit-scrollbar-track { background: #F1F5F9; }
        ::-webkit-scrollbar-thumb { background: #DC2626; border-radius: 10px; }

        .slim-footer {
            background: linear-gradient(135deg, #050B18 0%, #0A162C 50%, #060B16 100%);
            color: #FFFFFF;
            border-top: 1px solid rgba(220, 38, 38, 0.20);
            position: relative;
        }
    </style>
</head>
<body class="antialiased text-slate-900 bg-[#FFFDFD] selection:bg-rose-500 selection:text-white text-base">

    <!-- ============================================================
    MOBILE OVERLAY & DRAWER MENU
    ============================================================ -->
    <div class="mobile-overlay" id="mobileOverlay"></div>
    <div class="mobile-menu" id="mobileMenu">
        <a  href="/#home" class="block py-3.5 text-[#0A0A0A] font-semibold border-b border-gray-100 hover:text-redAccent transition">Home</a>
        <div class="border-b border-gray-100 py-3">
            <div class="text-[#0A0A0A] font-bold text-sm mb-2 text-redAccent">About Us</div>
            <div class="pl-4 space-y-2 text-xs font-semibold">
                <a  href="/mission-vision" class="block py-1 text-redAccent font-bold">Mission and Vision</a>
                <a  href="/team" class="block py-1 text-gray-600 hover:text-redAccent">Our Team</a>
            </div>
        </div>
        <div class="border-b border-gray-100 py-3">
            <div class="text-[#0A0A0A] font-bold text-sm mb-2 text-redAccent">Destinations</div>
            <div class="pl-4 space-y-2 text-xs font-semibold">
                <a  href="/australia" class="block py-1 text-gray-600 hover:text-redAccent">🇦🇺 Study in Australia</a>
                <a  href="/canada" class="block py-1 text-gray-600 hover:text-redAccent">🇨🇦 Study in Canada</a>
                <a  href="/uk" class="block py-1 text-gray-600 hover:text-redAccent">🇬🇧 Study in UK</a>
                <a  href="/usa" class="block py-1 text-gray-600 hover:text-redAccent">🇺🇸 Study in USA</a>
                <a  href="/newzealand" class="block py-1 text-gray-600 hover:text-redAccent">🇳🇿 Study in New Zealand</a>
                <a  href="/europe" class="block py-1 text-gray-600 hover:text-redAccent">🇪🇺 Study in Europe</a>
            </div>
        </div>
        <a  href="/#partners" class="block py-3.5 text-[#0A0A0A] font-semibold border-b border-gray-100 hover:text-redAccent transition">Universities</a>
        <a  href="/#journey" class="block py-3.5 text-[#0A0A0A] font-semibold border-b border-gray-100 hover:text-redAccent transition">Study Journey</a>
        <button onclick="openAuthModal('login'); document.getElementById('mobileMenu')?.classList.remove('open'); document.getElementById('mobileOverlay')?.classList.remove('active');" class="mt-4 w-full flex items-center justify-center gap-2 bg-rose-50 text-gray-900 border border-rose-200 font-bold py-3 rounded-full hover:bg-redAccent hover:text-white transition shadow-sm">
            <i class="fas fa-user-circle text-base text-redAccent"></i> Login
        </button>
        <a  href="/#contact" class="mt-3 block w-full text-center bg-redAccent text-white font-semibold py-3.5 rounded-full hover:bg-redAccentDark transition shadow-md">Book Free Consultation</a>
    </div>

    <!-- ============================================================
    HEADER — Glass Navigation with Interactive Hover Dropdowns
    ============================================================ -->
    <header class="fixed top-0 left-0 w-full z-50 glass-nav scrolled" id="header">
        <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div class="flex items-center justify-between h-20">
                <a  href="/" class="flex items-center gap-3 group">
                    <img src="./Dream Sky Logo.jpeg" alt="DreamSky" class="w-10 h-10 rounded-xl object-contain bg-white p-1 shadow-md border border-gray-100 group-hover:scale-105 transition-transform duration-300" />
                    <div class="nav-logo-text font-bold text-xl leading-tight tracking-tight text-[#0A0A0A]">Dream<span class="text-blue-600">Sky</span></div>
                </a>

                <nav class="hidden xl:flex items-center gap-8">
                    <a  href="/#home" class="nav-link text-sm py-1">Home</a>
                    
                    <!-- About Us Dropdown Menu -->
                    <div class="relative group py-2">
                        <a  href="/#about" class="nav-link text-sm py-1 text-redAccent inline-flex items-center gap-1.5 cursor-pointer">
                            <span>About Us</span>
                            <i class="fas fa-chevron-down text-[10px] opacity-80 group-hover:rotate-180 transition-transform duration-300"></i>
                        </a>

                        <!-- Dropdown Popup Card -->
                        <div class="absolute top-full left-0 w-56 bg-white/95 backdrop-blur-xl rounded-2xl p-2 shadow-2xl border border-gray-100 opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-300 transform translate-y-2 group-hover:translate-y-0 z-50">
                            <a  href="/mission-vision" class="flex items-center gap-3 px-4 py-3 rounded-xl text-xs font-bold text-redAccent bg-rose-50/80 hover:translate-x-1 transition-all duration-200 group/item">
                                <i class="fas fa-bullseye text-redAccent w-4 text-center group-hover/item:scale-110 transition-transform"></i>
                                <span>Mission and Vision</span>
                            </a>
                            <a  href="/team" class="flex items-center gap-3 px-4 py-3 rounded-xl text-xs font-bold text-gray-700 hover:text-redAccent hover:bg-rose-50/80 hover:translate-x-1 transition-all duration-200 group/item">
                                <i class="fas fa-users text-redAccent w-4 text-center group-hover/item:scale-110 transition-transform"></i>
                                <span>Our Team</span>
                            </a>
                        </div>
                    </div>

                    <!-- Destinations Dropdown Menu -->
                    <div class="relative group py-2">
                        <a  href="/#destinations" class="nav-link text-sm py-1 inline-flex items-center gap-1.5 cursor-pointer hover:text-redAccent">
                            <span>Destinations</span>
                            <i class="fas fa-chevron-down text-[10px] opacity-80 group-hover:rotate-180 transition-transform duration-300"></i>
                        </a>

                        <!-- Dropdown Popup Card -->
                        <div class="absolute top-full left-0 w-60 bg-white/95 backdrop-blur-xl rounded-2xl p-2 shadow-2xl border border-gray-100 opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-300 transform translate-y-2 group-hover:translate-y-0 z-50">
                            <a  href="/australia" class="flex items-center gap-3 px-4 py-2.5 rounded-xl text-xs font-bold text-gray-700 hover:text-redAccent hover:bg-rose-50/80 hover:translate-x-1 transition-all duration-200 group/item">
                                <span class="text-base group-hover/item:scale-125 transition-transform">🇦🇺</span>
                                <span>Study in Australia</span>
                            </a>
                            <a  href="/canada" class="flex items-center gap-3 px-4 py-2.5 rounded-xl text-xs font-bold text-gray-700 hover:text-redAccent hover:bg-rose-50/80 hover:translate-x-1 transition-all duration-200 group/item">
                                <span class="text-base group-hover/item:scale-125 transition-transform">🇨🇦</span>
                                <span>Study in Canada</span>
                            </a>
                            <a  href="/uk" class="flex items-center gap-3 px-4 py-2.5 rounded-xl text-xs font-bold text-gray-700 hover:text-redAccent hover:bg-rose-50/80 hover:translate-x-1 transition-all duration-200 group/item">
                                <span class="text-base group-hover/item:scale-125 transition-transform">🇬🇧</span>
                                <span>Study in UK</span>
                            </a>
                            <a  href="/usa" class="flex items-center gap-3 px-4 py-2.5 rounded-xl text-xs font-bold text-gray-700 hover:text-redAccent hover:bg-rose-50/80 hover:translate-x-1 transition-all duration-200 group/item">
                                <span class="text-base group-hover/item:scale-125 transition-transform">🇺🇸</span>
                                <span>Study in USA</span>
                            </a>
                            <a  href="/newzealand" class="flex items-center gap-3 px-4 py-2.5 rounded-xl text-xs font-bold text-gray-700 hover:text-redAccent hover:bg-rose-50/80 hover:translate-x-1 transition-all duration-200 group/item">
                                <span class="text-base group-hover/item:scale-125 transition-transform">🇳🇿</span>
                                <span>Study in New Zealand</span>
                            </a>
                            <a  href="/europe" class="flex items-center gap-3 px-4 py-2.5 rounded-xl text-xs font-bold text-gray-700 hover:text-redAccent hover:bg-rose-50/80 hover:translate-x-1 transition-all duration-200 group/item">
                                <span class="text-base group-hover/item:scale-125 transition-transform">🇪🇺</span>
                                <span>Study in Europe</span>
                            </a>
                        </div>
                    </div>

                    <a  href="/#partners" class="nav-link text-sm py-1">Universities</a>
                    <a  href="/#journey" class="nav-link text-sm py-1">Journey</a>
                    <a  href="/#contact" class="nav-link text-sm py-1">Contact</a>
                </nav>

                <div class="flex items-center gap-2.5">
                    <button onclick="openAuthModal('login')" class="nav-login-btn hidden sm:inline-flex items-center gap-2 text-xs font-semibold px-5 py-2.5 rounded-full transition transform hover:-translate-y-0.5 shadow-md hover:shadow-lg cursor-pointer">
                        <i class="fas fa-user-circle text-sm"></i> Login
                    </button>
                    <a  href="/#contact" class="nav-cta-btn hidden sm:inline-flex text-xs font-semibold px-5 py-2.5 rounded-full transition transform hover:-translate-y-0.5 shadow-md hover:shadow-lg">
                        Book Consultation <i class="fas fa-arrow-right ml-2 my-auto group-hover:translate-x-1 transition-transform"></i>
                    </a>
                    <button class="xl:hidden p-2 text-gray-900 hover:text-redAccent hover:scale-110 transition focus:outline-none hamburger-icon" id="hamburger" aria-label="Toggle Navigation">
                        <i class="fas fa-bars text-2xl"></i>
                    </button>
                </div>
            </div>
        </div>
    </header>

    <!-- ============================================================
    2. MISSION & VISION HERO SECTION — Matches Reference Background 1:1
    ============================================================ -->
    <section class="pt-32 sm:pt-40 pb-28 bg-gradient-to-br from-[#FFF8F8] via-[#FFFDFD] to-[#FFF5F5] relative overflow-hidden">
        
        <!-- TOP LEFT CONCENTRIC SOFT AURA RINGS (Exactly around Our Purpose badge like user screenshot) -->
        <div class="absolute top-0 left-0 w-[550px] h-[550px] pointer-events-none z-0">
            <svg viewBox="0 0 500 500" class="w-full h-full text-redAccent" fill="none" stroke="currentColor">
                <circle cx="100" cy="180" r="160" stroke="#E11D48" stroke-width="1.2" opacity="0.18"/>
                <circle cx="100" cy="180" r="230" stroke="#E11D48" stroke-width="1.2" opacity="0.14"/>
                <circle cx="100" cy="180" r="300" stroke="#E11D48" stroke-width="1.2" opacity="0.10"/>
                <circle cx="100" cy="180" r="370" stroke="#E11D48" stroke-width="1" opacity="0.06"/>
            </svg>
        </div>

        <!-- TOP RIGHT DOTTED SPIRAL ARCS & GLOBE DOT MESH (Exact Match to User Screenshot) -->
        <div class="absolute -top-10 -right-10 w-[600px] h-[600px] sm:w-[700px] sm:h-[700px] pointer-events-none z-0">
            <svg viewBox="0 0 600 600" class="w-full h-full text-redAccent" fill="none" stroke="currentColor">
                <defs>
                    <pattern id="dotGridMesh" x="0" y="0" width="18" height="18" patternUnits="userSpaceOnUse">
                        <circle cx="4" cy="4" r="2" fill="#E11D48" opacity="0.5"/>
                    </pattern>
                </defs>
                
                <!-- Vertical & Diagonal Dotted Arching Lines -->
                <path d="M 450 -50 C 450 200, 350 400, 250 600" stroke="#E11D48" stroke-width="1.5" stroke-dasharray="3 8" opacity="0.45"/>
                <path d="M 500 -50 C 500 220, 420 420, 320 600" stroke="#E11D48" stroke-width="1.5" stroke-dasharray="3 8" opacity="0.40"/>
                <path d="M 550 -50 C 550 250, 480 450, 380 600" stroke="#E11D48" stroke-width="1.5" stroke-dasharray="3 8" opacity="0.35"/>
                
                <!-- Concentric Dotted Spiral Orbit Lines -->
                <circle cx="500" cy="100" r="420" stroke="#E11D48" stroke-width="1.5" stroke-dasharray="3 8" opacity="0.4"/>
                <circle cx="500" cy="100" r="350" stroke="#E11D48" stroke-width="1.5" stroke-dasharray="3 8" opacity="0.35"/>
                <circle cx="500" cy="100" r="280" stroke="#E11D48" stroke-width="1.5" stroke-dasharray="3 8" opacity="0.3"/>
                
                <!-- Globe Dot Grid Mesh in Top Right -->
                <circle cx="500" cy="100" r="220" fill="url(#dotGridMesh)" opacity="0.45"/>
            </svg>
        </div>

        <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
            <div class="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
                
                <!-- Left Content Block (Enlarged Crisp Typography) -->
                <div class="lg:col-span-5 space-y-7">
                    <span class="inline-flex items-center gap-2 bg-white border border-rose-200/80 text-redAccent font-black text-xs px-5 py-2 rounded-full uppercase tracking-wider shadow-sm">
                        <span class="w-2.5 h-2.5 rounded-full bg-redAccent animate-pulse"></span> OUR PURPOSE SINCE 2015
                    </span>

                    <h1 class="text-5xl sm:text-6xl lg:text-7xl font-black text-[#0A0A0A] tracking-tight leading-[1.10]">
                        Our Mission & <br />
                        <span class="text-redAccent">Vision</span>
                    </h1>

                    <p class="text-gray-700 text-base sm:text-lg lg:text-xl leading-relaxed font-medium max-w-xl">
                        Envisioned with a future where every student can access quality international education. Collectively, with the support of experienced counsellors and strong global partnerships, we provide the right guidance for students.
                    </p>

                    <!-- CTA Buttons -->
                    <div class="pt-2 flex flex-wrap items-center gap-4">
                        <a href="#values-section" class="bg-redAccent hover:bg-redAccentDark text-white font-extrabold text-base px-8 py-4 rounded-2xl transition-all duration-300 shadow-xl shadow-redAccent/25 flex items-center gap-2.5">
                            <span>Explore Our Values</span> <i class="fas fa-chevron-down text-xs"></i>
                        </a>
                        <a  href="/#about" class="bg-white hover:bg-rose-50/50 border-2 border-redAccent text-redAccent font-extrabold text-base px-8 py-4 rounded-2xl transition-all duration-300 shadow-sm flex items-center gap-2.5">
                            <i class="far fa-file-alt text-redAccent text-lg"></i> <span>Read Our Story</span>
                        </a>
                    </div>
                </div>

                <!-- Right 2 Cards Block (Enlarged Mission & Vision Cards) -->
                <div class="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-7 relative z-10">
                    
                    <!-- Mission Card -->
                    <div class="purpose-card p-8 sm:p-10 flex flex-col justify-between relative overflow-hidden bg-white">
                        <div>
                            <!-- Red Circle Flag Icon -->
                            <div class="w-14 h-14 rounded-2xl bg-rose-50 text-redAccent border border-rose-100 flex items-center justify-center text-xl mb-7 shadow-sm">
                                <i class="fas fa-flag text-redAccent"></i>
                            </div>

                            <span class="text-xs font-black text-redAccent uppercase tracking-widest block mb-1">MISSION</span>
                            <h3 class="text-2xl sm:text-3xl font-black text-[#0A0A0A] mb-4 tracking-tight leading-snug">
                                Guiding Students Towards Success
                            </h3>
                            
                            <p class="text-gray-700 text-sm sm:text-base leading-relaxed font-normal">
                                Envisioned with a future where every student can access quality international education. Collectively, with the support of experienced counsellors and strong global partnerships, we provide the right guidance for students. DreamSky helps them achieve their academic and career goals by connecting them to global opportunities.
                            </p>
                        </div>

                        <!-- Floating Stat Badge -->
                        <div class="mt-10 pt-7 border-t border-gray-100 flex items-center gap-4">
                            <div class="w-12 h-12 rounded-2xl bg-rose-50 text-redAccent border border-rose-100 flex items-center justify-center text-base shrink-0 font-bold">
                                <i class="fas fa-users text-redAccent"></i>
                            </div>
                            <div>
                                <div class="text-xs font-extrabold text-gray-400 uppercase tracking-wider">GUIDED OVER</div>
                                <div class="text-base sm:text-lg font-black text-[#0A0A0A]">5,000+ Students</div>
                            </div>
                        </div>
                    </div>

                    <!-- Vision Card -->
                    <div class="purpose-card p-8 sm:p-10 flex flex-col justify-between relative overflow-hidden bg-white">
                        <div>
                            <!-- Red Circle Eye Icon -->
                            <div class="w-14 h-14 rounded-2xl bg-rose-50 text-redAccent border border-rose-100 flex items-center justify-center text-xl mb-7 shadow-sm">
                                <i class="fas fa-eye text-redAccent"></i>
                            </div>

                            <span class="text-xs font-black text-redAccent uppercase tracking-widest block mb-1">VISION</span>
                            <h3 class="text-2xl sm:text-3xl font-black text-[#0A0A0A] mb-4 tracking-tight leading-snug">
                                Creating Opportunities Without Borders
                            </h3>
                            
                            <p class="text-gray-700 text-sm sm:text-base leading-relaxed font-normal">
                                Dedicated to empowering students with confidence, skills, and global perspective through dedicated support. Visioned to help students be global citizens and build successful futures with the right direction and opportunities. We intend to provide the right guidance to students to gain academic ambitions and connect with international opportunities in the future.
                            </p>
                        </div>

                        <!-- Floating Stat Badge -->
                        <div class="mt-10 pt-7 border-t border-gray-100 flex items-center gap-4">
                            <div class="w-12 h-12 rounded-2xl bg-rose-50 text-redAccent border border-rose-100 flex items-center justify-center text-base shrink-0 font-bold">
                                <i class="fas fa-globe-americas text-redAccent"></i>
                            </div>
                            <div>
                                <div class="text-xs font-extrabold text-gray-400 uppercase tracking-wider">GLOBAL NETWORK</div>
                                <div class="text-base sm:text-lg font-black text-[#0A0A0A]">300+ Partner Universities</div>
                            </div>
                        </div>
                    </div>

                </div>

            </div>
        </div>

        <!-- RED CITY LANDMARK SKYLINE BANNER (Big Ben, London Eye, Sydney Opera House, CN Tower, Skyscrapers) -->
        <div class="absolute bottom-0 left-0 right-0 h-36 sm:h-44 pointer-events-none z-0 overflow-hidden flex items-end">
            <!-- Skyline Banner Image Overlay with Blend -->
            <img src="./red_skyline.png" alt="World Landmarks Red Skyline" class="w-full h-full object-cover object-bottom opacity-40 mix-blend-multiply" onerror="this.style.opacity='0.25';" />
            
            <!-- Gradient Wave Transition along bottom -->
            <div class="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#FFFDFD] via-[#FFFDFD]/80 to-transparent"></div>
        </div>
    </section>

    <!-- ============================================================
    3. CORE VALUES SECTION — LARGER CARDS ARRANGED IN 2 ROWS (3 CARDS PER ROW)
    ============================================================ -->
    <section class="py-24 bg-white relative z-20" id="values-section">
        <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            
            <!-- Section Header -->
            <div class="text-center max-w-3xl mx-auto mb-16">
                <span class="text-redAccent font-black text-xs tracking-[0.25em] uppercase flex items-center justify-center gap-3">
                    <span class="w-8 h-[2px] bg-redAccent rounded-full inline-block"></span> 
                    VALUES THAT DEFINE US 
                    <span class="w-8 h-[2px] bg-redAccent rounded-full inline-block"></span>
                </span>
                <h2 class="text-4xl sm:text-5xl font-black text-[#0A0A0A] mt-3 tracking-tight">
                    Our Core Values
                </h2>
                <p class="text-gray-600 mt-4 text-base sm:text-lg leading-relaxed font-normal">
                    The fundamental principles that shape our guidance, student partnerships, and educational excellence.
                </p>
            </div>

            <!-- 6 Core Values Grid — 2 ROWS OF 3 LARGE CARDS -->
            <div class="grid grid-cols-1 md:grid-cols-3 gap-8 sm:gap-10">
                
                <!-- 1. Student First -->
                <div class="value-card-large flex flex-col justify-between group">
                    <div>
                        <div class="w-16 h-16 rounded-2xl bg-rose-50 text-redAccent border border-rose-100 flex items-center justify-center text-2xl mb-7 shadow-sm group-hover:bg-redAccent group-hover:text-white transition-colors duration-300">
                            <i class="fas fa-user"></i>
                        </div>
                        <h3 class="text-2xl font-black text-[#0A0A0A] mb-3 tracking-tight">
                            1. Student First
                        </h3>
                        <p class="text-gray-600 text-base leading-relaxed font-normal">
                            We prioritize students' goals, academic aspirations, and future career success above everything else we do.
                        </p>
                    </div>
                </div>

                <!-- 2. Integrity -->
                <div class="value-card-large flex flex-col justify-between group">
                    <div>
                        <div class="w-16 h-16 rounded-2xl bg-rose-50 text-redAccent border border-rose-100 flex items-center justify-center text-2xl mb-7 shadow-sm group-hover:bg-redAccent group-hover:text-white transition-colors duration-300">
                            <i class="fas fa-shield-alt"></i>
                        </div>
                        <h3 class="text-2xl font-black text-[#0A0A0A] mb-3 tracking-tight">
                            2. Integrity
                        </h3>
                        <p class="text-gray-600 text-base leading-relaxed font-normal">
                            We uphold 100% honesty, ethical standards, and total transparency in every counselling and application step.
                        </p>
                    </div>
                </div>

                <!-- 3. Excellence -->
                <div class="value-card-large flex flex-col justify-between group">
                    <div>
                        <div class="w-16 h-16 rounded-2xl bg-rose-50 text-redAccent border border-rose-100 flex items-center justify-center text-2xl mb-7 shadow-sm group-hover:bg-redAccent group-hover:text-white transition-colors duration-300">
                            <i class="fas fa-award"></i>
                        </div>
                        <h3 class="text-2xl font-black text-[#0A0A0A] mb-3 tracking-tight">
                            3. Excellence
                        </h3>
                        <p class="text-gray-600 text-base leading-relaxed font-normal">
                            We are committed to delivering the highest quality guidance, university admissions, and visa documentation.
                        </p>
                    </div>
                </div>

                <!-- 4. Global Mindset -->
                <div class="value-card-large flex flex-col justify-between group">
                    <div>
                        <div class="w-16 h-16 rounded-2xl bg-rose-50 text-redAccent border border-rose-100 flex items-center justify-center text-2xl mb-7 shadow-sm group-hover:bg-redAccent group-hover:text-white transition-colors duration-300">
                            <i class="fas fa-handshake"></i>
                        </div>
                        <h3 class="text-2xl font-black text-[#0A0A0A] mb-3 tracking-tight">
                            4. Global Mindset
                        </h3>
                        <p class="text-gray-600 text-base leading-relaxed font-normal">
                            We encourage international thinking, cultural openness, and global career opportunities for every student.
                        </p>
                    </div>
                </div>

                <!-- 5. Collaboration -->
                <div class="value-card-large flex flex-col justify-between group">
                    <div>
                        <div class="w-16 h-16 rounded-2xl bg-rose-50 text-redAccent border border-rose-100 flex items-center justify-center text-2xl mb-7 shadow-sm group-hover:bg-redAccent group-hover:text-white transition-colors duration-300">
                            <i class="fas fa-users"></i>
                        </div>
                        <h3 class="text-2xl font-black text-[#0A0A0A] mb-3 tracking-tight">
                            5. Collaboration
                        </h3>
                        <p class="text-gray-600 text-base leading-relaxed font-normal">
                            We believe in the power of teamwork, strong university partnerships, and supporting families throughout the journey.
                        </p>
                    </div>
                </div>

                <!-- 6. Empowerment -->
                <div class="value-card-large flex flex-col justify-between group">
                    <div>
                        <div class="w-16 h-16 rounded-2xl bg-rose-50 text-redAccent border border-rose-100 flex items-center justify-center text-2xl mb-7 shadow-sm group-hover:bg-redAccent group-hover:text-white transition-colors duration-300">
                            <i class="fas fa-bullseye"></i>
                        </div>
                        <h3 class="text-2xl font-black text-[#0A0A0A] mb-3 tracking-tight">
                            6. Empowerment
                        </h3>
                        <p class="text-gray-600 text-base leading-relaxed font-normal">
                            We empower students with skills, knowledge, and confidence to make informed life-changing decisions.
                        </p>
                    </div>
                </div>

            </div>

        </div>
    </section>

    <!-- ============================================================
    4. FOOTER — Corporate Blue Brand Gradient Footer (Matches Landing Page 1:1)
    ============================================================ -->
    <footer class="slim-footer py-14">
        <!-- Top Royal Blue & Red Brand Line -->
        <div class="h-1 w-full bg-gradient-to-r from-blue-600 via-redAccent to-blue-500 absolute top-0 left-0 right-0"></div>

        <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-10 pb-12 border-b border-white/10">
                
                <!-- Col 1: Brand, Bio & Accreditations (4 cols) -->
                <div class="lg:col-span-4 space-y-4">
                    <div class="flex items-center gap-3">
                        <img src="./Dream Sky Logo.jpeg" alt="DreamSky" class="w-11 h-11 rounded-xl object-contain bg-white p-1 shadow-md border border-white/20" />
                        <div class="text-white font-black text-2xl leading-tight tracking-tight">Dream<span class="text-blue-600">Sky</span></div>
                    </div>
                    <p class="text-xs text-gray-300 leading-relaxed font-normal">
                        Nepal's premier education consultancy empowering students with admissions, visa guidance, test prep (IELTS/PTE), and post-arrival support for top global universities.
                    </p>
                    
                    <!-- Govt Approval Badges -->
                    <div class="flex flex-wrap items-center gap-2 pt-1">
                        <span class="bg-blue-900/60 text-blue-200 border border-blue-700/50 text-[10px] font-semibold px-2.5 py-1 rounded-md">
                            <i class="fas fa-check-circle text-blue-400 mr-1"></i> MOEST Approved
                        </span>
                        <span class="bg-red-900/40 text-red-200 border border-red-700/40 text-[10px] font-semibold px-2.5 py-1 rounded-md">
                            <i class="fas fa-shield-alt text-red-400 mr-1"></i> TITI Certified
                        </span>
                    </div>

                    <!-- Social Icons (Facebook, Instagram & TikTok Only) -->
                    <div class="flex gap-2.5 pt-2">
                        <a href="#" class="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center text-gray-300 hover:bg-redAccent hover:text-white transition-all duration-300 text-xs shadow-sm" title="Facebook"><i class="fab fa-facebook-f"></i></a>
                        <a href="#" class="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center text-gray-300 hover:bg-redAccent hover:text-white transition-all duration-300 text-xs shadow-sm" title="Instagram"><i class="fab fa-instagram"></i></a>
                        <a href="#" class="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center text-gray-300 hover:bg-redAccent hover:text-white transition-all duration-300 text-xs shadow-sm" title="TikTok"><i class="fab fa-tiktok"></i></a>
                    </div>
                </div>

                <!-- Col 2: Navigation Links (2 cols) -->
                <div class="lg:col-span-2 space-y-3">
                    <h4 class="text-xs font-bold text-white uppercase tracking-wider border-b border-blue-500/30 pb-2 inline-block">Quick Links</h4>
                    <ul class="space-y-2 text-xs text-gray-300 font-medium">
                        <li><a  href="/#home" class="hover:text-blue-400 transition flex items-center gap-1.5"><i class="fas fa-chevron-right text-[8px] text-blue-500"></i> Home</a></li>
                        <li><a  href="/mission-vision" class="hover:text-blue-400 transition flex items-center gap-1.5"><i class="fas fa-chevron-right text-[8px] text-blue-500"></i> Mission & Vision</a></li>
                        <li><a  href="/team" class="hover:text-blue-400 transition flex items-center gap-1.5"><i class="fas fa-chevron-right text-[8px] text-blue-500"></i> Our Team</a></li>
                        <li><a  href="/#destinations" class="hover:text-blue-400 transition flex items-center gap-1.5"><i class="fas fa-chevron-right text-[8px] text-blue-500"></i> Destinations</a></li>
                        <li><a  href="/#partners" class="hover:text-blue-400 transition flex items-center gap-1.5"><i class="fas fa-chevron-right text-[8px] text-blue-500"></i> Universities</a></li>
                        <li><a  href="/#journey" class="hover:text-blue-400 transition flex items-center gap-1.5"><i class="fas fa-chevron-right text-[8px] text-blue-500"></i> Study Journey</a></li>
                        <li><a  href="/#contact" class="hover:text-blue-400 transition flex items-center gap-1.5"><i class="fas fa-chevron-right text-[8px] text-blue-500"></i> Contact Us</a></li>
                    </ul>
                </div>

                <!-- Col 3: Study Destinations (3 cols) -->
                <div class="lg:col-span-3 space-y-3">
                    <h4 class="text-xs font-bold text-white uppercase tracking-wider border-b border-blue-500/30 pb-2 inline-block">Top Countries</h4>
                    <ul class="space-y-2 text-xs text-gray-300 font-medium">
                        <li><a  href="/australia" class="hover:text-blue-400 transition flex items-center gap-2">🇦🇺 Study in Australia</a></li>
                        <li><a  href="/canada" class="hover:text-blue-400 transition flex items-center gap-2">🇨🇦 Study in Canada</a></li>
                        <li><a  href="/uk" class="hover:text-blue-400 transition flex items-center gap-2">🇬🇧 Study in United Kingdom</a></li>
                        <li><a  href="/usa" class="hover:text-blue-400 transition flex items-center gap-2">🇺🇸 Study in United States</a></li>
                        <li><a  href="/newzealand" class="hover:text-blue-400 transition flex items-center gap-2">🇳🇿 Study in New Zealand</a></li>
                    </ul>
                </div>

                <!-- Col 4: Central Office & Support Hours (3 cols) -->
                <div class="lg:col-span-3 space-y-3">
                    <h4 class="text-xs font-bold text-white uppercase tracking-wider border-b border-blue-500/30 pb-2 inline-block">Headquarters</h4>
                    <ul class="space-y-2.5 text-xs text-gray-300">
                        <li class="flex items-start gap-2.5">
                            <div class="w-6 h-6 rounded-md bg-blue-900/60 border border-blue-700/50 flex items-center justify-center text-blue-400 text-[10px] shrink-0 mt-0.5"><i class="fas fa-map-marker-alt"></i></div>
                            <a href="https://maps.app.goo.gl/4uaCbrnNGFcTqChk9" target="_blank" rel="noopener noreferrer" class="hover:text-blue-400 transition underline underline-offset-2">2nd Floor, KL Tower, Boudhanath Sadak, Kathmandu 44600</a>
                        </li>
                        <li class="flex items-center gap-2.5">
                            <div class="w-6 h-6 rounded-md bg-blue-900/40 border border-blue-700/40 flex items-center justify-center text-blue-400 text-[10px] shrink-0"><i class="fas fa-phone-alt"></i></div>
                            <a href="tel:015928292" class="hover:text-white transition" target="_blank" rel="noopener noreferrer">01-5928292</a>
                        </li>
                        <li class="flex items-center gap-2.5">
                            <div class="w-6 h-6 rounded-md bg-emerald-900/40 border border-emerald-700/40 flex items-center justify-center text-emerald-400 text-[10px] shrink-0"><i class="fab fa-whatsapp"></i></div>
                            <a href="https://wa.me/9779768987156?text=Hello%20Dream%20Sky,%20I%20am%20interested%20in%20studying%20abroad." target="_blank" rel="noopener noreferrer" class="hover:text-emerald-400 transition">+977 9768987156 (Chat on WhatsApp)</a>
                        </li>
                        <li class="flex items-center gap-2.5">
                            <div class="w-6 h-6 rounded-md bg-blue-900/60 border border-blue-700/50 flex items-center justify-center text-blue-400 text-[10px] shrink-0"><i class="fas fa-envelope"></i></div>
                            <a href="mailto:info@dreamsky.edu.np" class="hover:text-white transition" target="_blank" rel="noopener noreferrer">info@dreamsky.edu.np</a>
                        </li>
                        <li class="flex items-center gap-2.5 text-[11px] text-gray-400 pt-1">
                            <i class="far fa-clock text-amber-400 text-xs"></i>
                            <span>Sun – Fri: 7:00 AM – 6:00 PM</span>
                        </li>
                    
                        <!-- Embedded Map in Footer for all pages -->
                        <li class="pt-2">
                            <div class="w-full h-32 rounded-xl overflow-hidden border border-white/10 relative">
                                <iframe src="https://maps.google.com/maps?q=2nd%20Floor%2C%20KL%20Tower%2C%20Boudhanath%20Sadak%2C%20Kathmandu%2044600&t=&z=17&ie=UTF8&iwloc=&output=embed" class="w-full h-full border-0" allowfullscreen="" loading="lazy" referrerpolicy="no-referrer-when-downgrade" title="DreamSky Location Map"></iframe>
                            </div>
                        </li>
</ul>
                </div>

            </div>

            <!-- Bottom Copyright Bar -->
            <div class="pt-6 flex flex-col sm:flex-row justify-between items-center gap-3 text-xs text-gray-400">
                <div>&copy; 2026 Dream Sky Education Consultancy. All rights reserved.</div>
                <div class="flex items-center gap-5 font-medium">
                    <a  href="/privacy" class="hover:text-white transition">Privacy Policy</a>
                    <a  href="/terms" class="hover:text-white transition">Terms of Service</a>
                    <a href="#" class="w-8 h-8 rounded-xl bg-redAccent/30 hover:bg-redAccent text-rose-200 hover:text-white border border-rose-500/40 flex items-center justify-center transition-all duration-300" title="Back to top">
                        <i class="fas fa-arrow-up text-xs"></i>
                    </a>
                </div>
            </div>
        </div>
    </footer>

    <!-- ============================================================
    JAVASCRIPT ENGINE — Mobile Navigation & Interactions
    ============================================================ -->
    <script>
        const hamburger = document.getElementById('hamburger');
        const mobileMenu = document.getElementById('mobileMenu');
        const mobileOverlay = document.getElementById('mobileOverlay');

        function toggleMobile() {
            if (mobileMenu && mobileOverlay) {
                mobileMenu.classList.toggle('open');
                mobileOverlay.classList.toggle('active');
                document.body.style.overflow = mobileMenu.classList.contains('open') ? 'hidden' : '';
            }
        }

        if (hamburger) hamburger.addEventListener('click', toggleMobile);
        if (mobileOverlay) mobileOverlay.addEventListener('click', toggleMobile);
        document.querySelectorAll('.mobile-menu a').forEach(link => {
            link.addEventListener('click', toggleMobile);
        });
    <\/script>

    
<!-- Header Glass Scroll Listener (Transitions exactly when scrolling past Hero Section) -->
    <script>
        (function() {
            const header = document.getElementById('header');
            const heroSection = document.getElementById('home') || document.querySelector('section');
            function updateHeaderScroll() {
                if (!header) return;
                const heroHeight = heroSection ? heroSection.offsetHeight : 600;
                const headerHeight = header.offsetHeight || 80;
                const threshold = Math.max(100, heroHeight - headerHeight);
                if (window.scrollY > threshold) {
                    header.classList.add('scrolled');
                } else {
                    header.classList.remove('scrolled');
                }
            }
            window.addEventListener('scroll', updateHeaderScroll);
            window.addEventListener('resize', updateHeaderScroll);
            updateHeaderScroll();
        })();
    <\/script>


    <script>window.__DREAMSKY_ROUTE__ = "/mission-vision";<\/script>
    <!-- DreamSky CRM Bridge (Single Auth, React Router Sync & Real Inquiry Submission) -->
    <script id="dreamsky-site-bridge">
      (function () {
        var DEFAULT_DESTINATION = "";
        var currentAuthState = { isAuthenticated: false, dashboardPath: '/dashboard/super-admin' };
        var PARENT_ORIGIN = (function () {
          try {
            if (window.parent && window.parent.location && window.parent.location.origin && window.parent.location.origin !== 'null') {
              return window.parent.location.origin;
            }
          } catch (_) {}
          return '*';
        })();

        function postToParent(payload) {
          try {
            if (window.parent && window.parent !== window) {
              window.parent.postMessage(payload, PARENT_ORIGIN || '*');
            }
          } catch (_) {}
        }

        function updateLoginButtons(state) {
          currentAuthState = state || currentAuthState;
          var btns = document.querySelectorAll('button[onclick*="openAuthModal"]');
          btns.forEach(function (btn) {
            var oc = btn.getAttribute('onclick') || '';
            if (oc.indexOf("'login'") === -1 && oc.indexOf('"login"') === -1) return;
            if (currentAuthState.isAuthenticated) {
              btn.innerHTML = '<i class="fas fa-columns text-sm"></i> Go to Dashboard';
              btn.setAttribute('title', 'Return to CRM Dashboard');
            } else {
              btn.innerHTML = '<i class="fas fa-user-circle text-sm"></i> Login';
              btn.setAttribute('title', 'Sign in to DreamSky CRM');
            }
          });
        }

        window.openAuthModal = function (tab) {
          var t = String(tab || 'login').toLowerCase();
          if (t === 'login') {
            var menu = document.getElementById('mobileMenu');
            var overlay = document.getElementById('mobileOverlay');
            if (menu) menu.classList.remove('open');
            if (overlay) overlay.classList.remove('active');
            document.body.style.overflow = '';
            postToParent({
              type: 'DREAMSKY_NAVIGATE',
              to: currentAuthState.isAuthenticated
                ? (currentAuthState.dashboardPath || '/dashboard/super-admin')
                : '/login',
            });
            return;
          }
          postToParent({
            type: 'DREAMSKY_OPEN_CONSULTATION',
            destination: DEFAULT_DESTINATION || '',
          });
        };

        window.closeAuthModal = function () {};
        window.switchAuthTab = function () {};

        // Intercept internal navigation links so React Router handles page transitions smoothly
        document.addEventListener('click', function (e) {
          var anchor = e.target && e.target.closest ? e.target.closest('a[href]') : null;
          if (!anchor) return;
          var href = anchor.getAttribute('href') || '';
          if (!href || href.startsWith('http://') || href.startsWith('https://') || href.startsWith('mailto:') || href.startsWith('tel:')) {
            return;
          }

          // Pure hash link on current page
          if (href.startsWith('#')) {
            e.preventDefault();
            var targetId = href.slice(1);
            var el = targetId ? document.getElementById(targetId) : null;
            if (el) {
              el.scrollIntoView({ behavior: 'smooth' });
            } else {
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }
            var menu = document.getElementById('mobileMenu');
            var overlay = document.getElementById('mobileOverlay');
            if (menu) menu.classList.remove('open');
            if (overlay) overlay.classList.remove('active');
            document.body.style.overflow = '';
            return;
          }

          if (href.startsWith('/')) {
            e.preventDefault();
            var menu2 = document.getElementById('mobileMenu');
            var overlay2 = document.getElementById('mobileOverlay');
            if (menu2) menu2.classList.remove('open');
            if (overlay2) overlay2.classList.remove('active');
            document.body.style.overflow = '';

            var parts = href.split('#');
            var targetPath = parts[0] || '/';
            var targetHash = parts[1] ? '#' + parts[1] : '';
            if (targetPath === window.__DREAMSKY_ROUTE__ && targetHash) {
              var hashEl = document.getElementById(targetHash.slice(1));
              if (hashEl) {
                hashEl.scrollIntoView({ behavior: 'smooth' });
                return;
              }
            }
            postToParent({ type: 'DREAMSKY_NAVIGATE', to: href });
          }
        });

        function showFormStatus(form, ok, text) {
          var box = form.querySelector('.dreamsky-form-status');
          if (!box) {
            box = document.createElement('div');
            box.className = 'dreamsky-form-status';
            box.style.marginTop = '10px';
            box.style.padding = '10px 12px';
            box.style.borderRadius = '12px';
            box.style.fontSize = '12px';
            box.style.fontWeight = '600';
            form.appendChild(box);
          }
          box.textContent = text;
          box.style.background = ok ? '#ECFDF5' : '#FEF2F2';
          box.style.color = ok ? '#065F46' : '#991B1B';
          box.style.border = ok ? '1px solid #A7F3D0' : '1px solid #FECACA';
        }

        function attachRealInquiryHandler(form) {
          if (!form || form.dataset.dreamskyBound === '1') return;
          form.dataset.dreamskyBound = '1';
          form.addEventListener('submit', async function (e) {
            e.preventDefault();
            var submitBtn = form.querySelector('button[type="submit"]');
            var originalBtnHtml = submitBtn ? submitBtn.innerHTML : '';

            var nameEl = form.querySelector('#name, input[type="text"]');
            var emailEl = form.querySelector('#email, input[type="email"]');
            var phoneEl = form.querySelector('#phone, input[type="tel"]');
            var selectEl = form.querySelector('#countrySelect, select');
            var msgEl = form.querySelector('#message, textarea');

            var name = nameEl ? String(nameEl.value || '').trim() : '';
            var phone = phoneEl ? String(phoneEl.value || '').trim() : '';
            var email = emailEl ? String(emailEl.value || '').trim() : '';
            var rawSelect = selectEl ? String(selectEl.value || '').trim() : '';
            var preferredCountry = DEFAULT_DESTINATION || rawSelect || '';
            var rawMsg = msgEl ? String(msgEl.value || '').trim() : '';
            var notesParts = [];
            if (DEFAULT_DESTINATION && rawSelect) {
              notesParts.push('Degree Level: ' + rawSelect);
            }
            if (rawMsg) notesParts.push(rawMsg);
            var message = notesParts.join(' | ') || ('Consultation request for ' + (preferredCountry || 'study abroad'));

            if (!name || !phone) {
              showFormStatus(form, false, 'Please fill in both your name and phone number.');
              return;
            }

            if (submitBtn) {
              submitBtn.disabled = true;
              submitBtn.style.opacity = '0.7';
              submitBtn.textContent = 'Submitting...';
            }

            try {
              var res = await fetch('/api/public/inquiry', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  name: name,
                  phone: phone,
                  email: email || undefined,
                  preferredCountry: preferredCountry || undefined,
                  message: message,
                }),
              });
              var json = {};
              try { json = await res.json(); } catch (_) {}
              if (!res.ok) {
                throw new Error((json && json.message) || 'Could not submit inquiry. Please try again.');
              }
              form.reset();
              showFormStatus(form, true, 'Thank you! Our senior counselor will contact you within 24 hours.');
            } catch (err) {
              showFormStatus(form, false, (err && err.message) || 'Submission failed. Please try again.');
            } finally {
              if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.style.opacity = '';
                submitBtn.innerHTML = originalBtnHtml;
              }
            }
          });
        }

        function initForms() {
          var contactForm = document.getElementById('contactForm');
          if (contactForm) attachRealInquiryHandler(contactForm);
          document.querySelectorAll('form[data-dreamsky-inquiry-form="true"]').forEach(attachRealInquiryHandler);
        }

        window.addEventListener('message', function (event) {
          if (event.source !== window.parent) return;
          if (PARENT_ORIGIN !== '*' && event.origin !== PARENT_ORIGIN) return;
          var data = event.data || {};
          if (data.type === 'DREAMSKY_AUTH_STATE') {
            updateLoginButtons(data);
          } else if (data.type === 'DREAMSKY_SCROLL_HASH' && data.hash) {
            var targetId = String(data.hash).replace(/^#/, '');
            var target = targetId ? document.getElementById(targetId) : null;
            if (target) {
              setTimeout(function () {
                target.scrollIntoView({ behavior: 'smooth' });
              }, 80);
            }
          }
        });

        if (document.readyState === 'loading') {
          document.addEventListener('DOMContentLoaded', initForms);
        } else {
          initForms();
        }
        postToParent({ type: 'DREAMSKY_IFRAME_READY' });
      })();
    <\/script>
</body>
</html>

`;export{e as default};