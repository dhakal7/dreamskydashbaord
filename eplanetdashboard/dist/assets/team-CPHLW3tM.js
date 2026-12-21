var e=`<!DOCTYPE html>\r
<html lang="en" class="scroll-smooth">\r
<head>
    <base href="/" />\r
    <meta charset="UTF-8" />\r
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />\r
    <title>Meet the Experts — DreamSky Education Consultancy</title>\r
\r
    <!-- Google Fonts & Font Awesome Icons -->\r
    <link rel="preconnect" href="https://fonts.googleapis.com">\r
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\r
    <link href="https://fonts.googleapis.com/css2?family=Caveat:wght@600;700&family=Plus+Jakarta+Sans:ital,wght@0,300;0,400;0,500;0,600;0,700;0,800;1,400&family=Inter:wght@300;400;500;600;700&display=swap" rel="stylesheet" />\r
    <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.0/css/all.min.css" />\r
    \r
    <!-- Tailwind CSS (CDN) -->\r
    <script src="https://cdn.tailwindcss.com"><\/script>\r
    <script>\r
        tailwind.config = {\r
            theme: {\r
                extend: {\r
                    fontFamily: { \r
                        'sans': ['"Plus Jakarta Sans"', 'Inter', 'sans-serif'],\r
                        'jakarta': ['"Plus Jakarta Sans"', 'sans-serif'],\r
                        'inter': ['Inter', 'sans-serif'],\r
                        'cursive': ['Caveat', 'Dancing Script', 'cursive'],\r
                    },\r
                    colors: {\r
                        navy: '#0A0A0A',\r
                        redAccent: '#DC2626',\r
                        redAccentDark: '#B91C1C',\r
                        grayBg: '#F8FAFC',\r
                        cardBg: '#FFFFFF',\r
                        darkCard: '#141414',\r
                    },\r
                    borderRadius: { 'xl': '20px', '2xl': '24px', '3xl': '32px' },\r
                    boxShadow: {\r
                        'soft': '0 10px 40px rgba(0,0,0,0.04)',\r
                        'glow': '0 12px 40px rgba(220,38,38,0.18)',\r
                        'glow-lg': '0 20px 60px rgba(220,38,38,0.25)',\r
                        'glass': '0 8px 32px rgba(0,0,0,0.04)',\r
                        'premium': '0 20px 60px rgba(0,0,0,0.08)',\r
                    }\r
                }\r
            }\r
        }\r
    <\/script>\r
    \r
    <style>\r
        body {\r
            font-family: 'Plus Jakarta Sans', sans-serif;\r
            color: #374151;\r
            -webkit-font-smoothing: antialiased;\r
        }\r
        h1, h2, h3, h4, h5, h6 {\r
            font-family: 'Plus Jakarta Sans', sans-serif;\r
            color: #0A0A0A;\r
        }\r
\r
        /* --- Header & Glass Navigation --- */\r
        .glass-nav {\r
            background: rgba(255, 255, 255, 0.95);\r
            backdrop-filter: blur(20px);\r
            -webkit-backdrop-filter: blur(20px);\r
            border-bottom: 1px solid rgba(229, 231, 235, 0.8);\r
            box-shadow: 0 4px 25px rgba(0, 0, 0, 0.04);\r
            transition: all 0.4s cubic-bezier(0.23, 1, 0.32, 1);\r
        }\r
        .glass-nav .nav-logo-text {\r
            color: #0A0A0A;\r
            transition: color 0.4s ease;\r
        }\r
        .glass-nav .nav-link {\r
            position: relative;\r
            font-weight: 500;\r
            color: #374151;\r
            transition: color 0.3s ease;\r
        }\r
        .glass-nav .nav-link::after {\r
            content: '';\r
            position: absolute;\r
            bottom: -4px;\r
            left: 0;\r
            width: 0;\r
            height: 2px;\r
            background: #DC2626;\r
            border-radius: 4px;\r
            transition: width 0.3s cubic-bezier(0.25, 0.46, 0.45, 0.94);\r
        }\r
        .glass-nav .nav-link:hover {\r
            color: #DC2626;\r
        }\r
        .glass-nav .nav-link:hover::after {\r
            width: 100%;\r
        }\r
        .glass-nav .nav-login-btn {\r
            background: #F3F4F6;\r
            border: 1px solid #E5E7EB;\r
            color: #1F2937;\r
            transition: all 0.3s ease;\r
        }\r
        .glass-nav .nav-login-btn:hover {\r
            background: #FEF2F2;\r
            border-color: #FECDD3;\r
            color: #DC2626;\r
            transform: translateY(-1px);\r
        }\r
        .glass-nav.scrolled .nav-login-btn {\r
            background: #F3F4F6;\r
            border-color: #E5E7EB;\r
            color: #1F2937;\r
        }\r
        .glass-nav.scrolled .nav-login-btn:hover {\r
            background: #FEF2F2;\r
            border-color: #FECDD3;\r
            color: #DC2626;\r
        }\r
\r
        .glass-nav .nav-cta-btn {\r
            background: #DC2626;\r
            color: #FFFFFF;\r
            box-shadow: 0 4px 20px rgba(220, 38, 38, 0.35);\r
            transition: all 0.3s ease;\r
        }\r
        .glass-nav .nav-cta-btn:hover {\r
            background: #B91C1C;\r
            transform: translateY(-1px);\r
        }\r
\r
        /* --- Mobile Navigation Drawer --- */\r
        .mobile-menu {\r
            position: fixed;\r
            top: 0;\r
            right: -100%;\r
            width: 100%;\r
            max-width: 380px;\r
            height: 100vh;\r
            background: #FFFFFF;\r
            padding: 90px 28px 40px;\r
            transition: right 0.4s cubic-bezier(0.23, 1, 0.32, 1);\r
            box-shadow: -10px 0 60px rgba(0, 0, 0, 0.10);\r
            overflow-y: auto;\r
            z-index: 1000;\r
        }\r
        .mobile-menu.open { right: 0; }\r
        .mobile-overlay {\r
            position: fixed;\r
            inset: 0;\r
            background: rgba(0, 0, 0, 0.50);\r
            backdrop-filter: blur(4px);\r
            opacity: 0;\r
            pointer-events: none;\r
            transition: opacity 0.4s ease;\r
            z-index: 999;\r
        }\r
        .mobile-overlay.active {\r
            opacity: 1;\r
            pointer-events: all;\r
        }\r
\r
        .stat-card-box {\r
            background: rgba(254, 242, 242, 0.6);\r
            border: 1px solid rgba(254, 226, 226, 0.8);\r
            transition: all 0.3s ease;\r
        }\r
        .stat-card-box:hover {\r
            background: rgba(254, 242, 242, 1);\r
            transform: translateY(-2px);\r
            box-shadow: 0 10px 25px rgba(220, 38, 38, 0.08);\r
        }\r
\r
        .team-card-avatar {\r
            position: relative;\r
        }\r
        .slim-footer {\r
            background: linear-gradient(135deg, #050B18 0%, #0A162C 50%, #060B16 100%);\r
            color: #FFFFFF;\r
            border-top: 1px solid rgba(220, 38, 38, 0.20);\r
            position: relative;\r
        }\r
    </style>\r
</head>\r
<body class="antialiased text-slate-900 bg-[#FFFDFD] selection:bg-rose-500 selection:text-white text-base">\r
\r
    <!-- ============================================================\r
    MOBILE OVERLAY & DRAWER MENU\r
    ============================================================ -->\r
    <div class="mobile-overlay" id="mobileOverlay"></div>\r
    <div class="mobile-menu" id="mobileMenu">\r
        <a  href="/#home" class="block py-3.5 text-[#0A0A0A] font-semibold border-b border-gray-100 hover:text-redAccent transition">Home</a>\r
        <div class="border-b border-gray-100 py-3">\r
            <div class="text-[#0A0A0A] font-bold text-sm mb-2 text-redAccent">About Us</div>\r
            <div class="pl-4 space-y-2 text-xs font-semibold">\r
                <a  href="/mission-vision" class="block py-1 text-gray-600 hover:text-redAccent">Mission and Vision</a>\r
                <a  href="/team" class="block py-1 text-redAccent font-bold">Our Team</a>\r
            </div>\r
        </div>\r
        <div class="border-b border-gray-100 py-3">\r
            <div class="text-[#0A0A0A] font-bold text-sm mb-2 text-redAccent">Destinations</div>\r
            <div class="pl-4 space-y-2 text-xs font-semibold">\r
                <a  href="/australia" class="block py-1 text-gray-600 hover:text-redAccent">🇦🇺 Study in Australia</a>\r
                <a  href="/canada" class="block py-1 text-gray-600 hover:text-redAccent">🇨🇦 Study in Canada</a>\r
                <a  href="/uk" class="block py-1 text-gray-600 hover:text-redAccent">🇬🇧 Study in UK</a>\r
                <a  href="/usa" class="block py-1 text-gray-600 hover:text-redAccent">🇺🇸 Study in USA</a>\r
                <a  href="/newzealand" class="block py-1 text-gray-600 hover:text-redAccent">🇳🇿 Study in New Zealand</a>\r
                <a  href="/europe" class="block py-1 text-gray-600 hover:text-redAccent">🇪🇺 Study in Europe</a>\r
            </div>\r
        </div>\r
        <a  href="/#partners" class="block py-3.5 text-[#0A0A0A] font-semibold border-b border-gray-100 hover:text-redAccent transition">Universities</a>\r
        <a  href="/#journey" class="block py-3.5 text-[#0A0A0A] font-semibold border-b border-gray-100 hover:text-redAccent transition">Study Journey</a>\r
        <button onclick="openAuthModal('login'); document.getElementById('mobileMenu')?.classList.remove('open'); document.getElementById('mobileOverlay')?.classList.remove('active');" class="mt-4 w-full flex items-center justify-center gap-2 bg-rose-50 text-gray-900 border border-rose-200 font-bold py-3 rounded-full hover:bg-redAccent hover:text-white transition shadow-sm">\r
            <i class="fas fa-user-circle text-base text-redAccent"></i> Login\r
        </button>\r
        <a  href="/#contact" class="mt-3 block w-full text-center bg-redAccent text-white font-semibold py-3.5 rounded-full hover:bg-redAccentDark transition shadow-md">Book Free Consultation</a>\r
    </div>\r
\r
    <!-- ============================================================\r
    HEADER — Glass Navigation with Interactive Hover Dropdowns\r
    ============================================================ -->\r
    <header class="fixed top-0 left-0 w-full z-50 glass-nav scrolled" id="header">\r
        <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">\r
            <div class="flex items-center justify-between h-20">\r
                <a  href="/" class="flex items-center gap-3 group">\r
                    <img src="./Dream Sky Logo.jpeg" alt="DreamSky" class="w-10 h-10 rounded-xl object-contain bg-white p-1 shadow-md border border-gray-100 group-hover:scale-105 transition-transform duration-300" />\r
                    <div class="nav-logo-text font-bold text-xl leading-tight tracking-tight text-[#0A0A0A]">Dream<span class="text-blue-600">Sky</span></div>\r
                </a>\r
\r
                <nav class="hidden xl:flex items-center gap-8">\r
                    <a  href="/#home" class="nav-link text-sm py-1">Home</a>\r
                    \r
                    <!-- About Us Dropdown Menu -->\r
                    <div class="relative group py-2">\r
                        <a  href="/#about" class="nav-link text-sm py-1 text-redAccent inline-flex items-center gap-1.5 cursor-pointer">\r
                            <span>About Us</span>\r
                            <i class="fas fa-chevron-down text-[10px] opacity-80 group-hover:rotate-180 transition-transform duration-300"></i>\r
                        </a>\r
\r
                        <!-- Dropdown Popup Card -->\r
                        <div class="absolute top-full left-0 w-56 bg-white/95 backdrop-blur-xl rounded-2xl p-2 shadow-2xl border border-gray-100 opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-300 transform translate-y-2 group-hover:translate-y-0 z-50">\r
                            <a  href="/mission-vision" class="flex items-center gap-3 px-4 py-3 rounded-xl text-xs font-bold text-gray-700 hover:text-redAccent hover:bg-rose-50/80 hover:translate-x-1 transition-all duration-200 group/item">\r
                                <i class="fas fa-bullseye text-redAccent w-4 text-center group-hover/item:scale-110 transition-transform"></i>\r
                                <span>Mission and Vision</span>\r
                            </a>\r
                            <a  href="/team" class="flex items-center gap-3 px-4 py-3 rounded-xl text-xs font-bold text-redAccent bg-rose-50/80 hover:translate-x-1 transition-all duration-200 group/item">\r
                                <i class="fas fa-users text-redAccent w-4 text-center group-hover/item:scale-110 transition-transform"></i>\r
                                <span>Our Team</span>\r
                            </a>\r
                        </div>\r
                    </div>\r
\r
                    <!-- Destinations Dropdown Menu -->\r
                    <div class="relative group py-2">\r
                        <a  href="/#destinations" class="nav-link text-sm py-1 inline-flex items-center gap-1.5 cursor-pointer hover:text-redAccent">\r
                            <span>Destinations</span>\r
                            <i class="fas fa-chevron-down text-[10px] opacity-80 group-hover:rotate-180 transition-transform duration-300"></i>\r
                        </a>\r
\r
                        <!-- Dropdown Popup Card -->\r
                        <div class="absolute top-full left-0 w-60 bg-white/95 backdrop-blur-xl rounded-2xl p-2 shadow-2xl border border-gray-100 opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-300 transform translate-y-2 group-hover:translate-y-0 z-50">\r
                            <a  href="/australia" class="flex items-center gap-3 px-4 py-2.5 rounded-xl text-xs font-bold text-gray-700 hover:text-redAccent hover:bg-rose-50/80 hover:translate-x-1 transition-all duration-200 group/item">\r
                                <span class="text-base group-hover/item:scale-125 transition-transform">🇦🇺</span>\r
                                <span>Study in Australia</span>\r
                            </a>\r
                            <a  href="/canada" class="flex items-center gap-3 px-4 py-2.5 rounded-xl text-xs font-bold text-gray-700 hover:text-redAccent hover:bg-rose-50/80 hover:translate-x-1 transition-all duration-200 group/item">\r
                                <span class="text-base group-hover/item:scale-125 transition-transform">🇨🇦</span>\r
                                <span>Study in Canada</span>\r
                            </a>\r
                            <a  href="/uk" class="flex items-center gap-3 px-4 py-2.5 rounded-xl text-xs font-bold text-gray-700 hover:text-redAccent hover:bg-rose-50/80 hover:translate-x-1 transition-all duration-200 group/item">\r
                                <span class="text-base group-hover/item:scale-125 transition-transform">🇬🇧</span>\r
                                <span>Study in UK</span>\r
                            </a>\r
                            <a  href="/usa" class="flex items-center gap-3 px-4 py-2.5 rounded-xl text-xs font-bold text-gray-700 hover:text-redAccent hover:bg-rose-50/80 hover:translate-x-1 transition-all duration-200 group/item">\r
                                <span class="text-base group-hover/item:scale-125 transition-transform">🇺🇸</span>\r
                                <span>Study in USA</span>\r
                            </a>\r
                            <a  href="/newzealand" class="flex items-center gap-3 px-4 py-2.5 rounded-xl text-xs font-bold text-gray-700 hover:text-redAccent hover:bg-rose-50/80 hover:translate-x-1 transition-all duration-200 group/item">\r
                                <span class="text-base group-hover/item:scale-125 transition-transform">🇳🇿</span>\r
                                <span>Study in New Zealand</span>\r
                            </a>\r
                            <a  href="/europe" class="flex items-center gap-3 px-4 py-2.5 rounded-xl text-xs font-bold text-gray-700 hover:text-redAccent hover:bg-rose-50/80 hover:translate-x-1 transition-all duration-200 group/item">\r
                                <span class="text-base group-hover/item:scale-125 transition-transform">🇪🇺</span>\r
                                <span>Study in Europe</span>\r
                            </a>\r
                        </div>\r
                    </div>\r
\r
                    <a  href="/#partners" class="nav-link text-sm py-1">Universities</a>\r
                    <a  href="/#journey" class="nav-link text-sm py-1">Journey</a>\r
                    <a  href="/#contact" class="nav-link text-sm py-1">Contact</a>\r
                </nav>\r
\r
                <div class="flex items-center gap-2.5">\r
                    <button onclick="openAuthModal('login')" class="nav-login-btn hidden sm:inline-flex items-center gap-2 text-xs font-semibold px-5 py-2.5 rounded-full transition transform hover:-translate-y-0.5 shadow-md hover:shadow-lg cursor-pointer">\r
                        <i class="fas fa-user-circle text-sm"></i> Login\r
                    </button>\r
                    <a  href="/#contact" class="nav-cta-btn hidden sm:inline-flex text-xs font-semibold px-5 py-2.5 rounded-full transition transform hover:-translate-y-0.5 shadow-md hover:shadow-lg">\r
                        Book Consultation <i class="fas fa-arrow-right ml-2 my-auto group-hover:translate-x-1 transition-transform"></i>\r
                    </a>\r
                    <button class="xl:hidden p-2 text-gray-900 hover:text-redAccent hover:scale-110 transition focus:outline-none hamburger-icon" id="hamburger" aria-label="Toggle Navigation">\r
                        <i class="fas fa-bars text-2xl"></i>\r
                    </button>\r
                </div>\r
            </div>\r
        </div>\r
    </header>\r
\r
    <!-- ============================================================\r
    2. HERO SECTION — Team & Opportunities Showcase\r
    ============================================================ -->\r
    <section class="pt-24 sm:pt-28 pb-14 bg-gradient-to-br from-red-50/50 via-white to-rose-50/40 relative overflow-hidden">\r
        <!-- Abstract Background Lines & Accents -->\r
        <div class="absolute -right-24 -top-24 w-[500px] h-[500px] rounded-full bg-red-100/40 blur-3xl pointer-events-none"></div>\r
        <div class="absolute left-10 bottom-10 w-72 h-72 rounded-full bg-blue-100/30 blur-3xl pointer-events-none"></div>\r
\r
        <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">\r
            <div class="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">\r
                \r
                <!-- Left Hero Copy -->\r
                <div class="lg:col-span-6 space-y-6">\r
                    <h1 class="text-4xl sm:text-6xl font-black text-[#0A0A0A] tracking-tight leading-[1.12]">\r
                        Meet the Experts <br />\r
                        Building Your <br />\r
                        <span class="text-redAccent">Global Future</span>\r
                    </h1>\r
\r
                    <p class="text-gray-600 text-base sm:text-lg max-w-xl leading-relaxed font-normal">\r
                        Our experienced counselors, visa specialists, and academic advisors guide students through every step—from choosing the right university to successfully arriving at their dream destination.\r
                    </p>\r
\r
                    <p class="text-gray-700 text-sm sm:text-base max-w-xl leading-relaxed font-semibold border-l-4 border-redAccent pl-4 py-1.5 bg-red-50/60 rounded-r-xl">\r
                        Our dedicated team is focused on making your abroad study journey smooth, transparent, and stress-free.\r
                    </p>\r
\r
                    <div class="pt-2 flex flex-wrap items-center gap-4">\r
                        <a  href="/#contact" class="bg-redAccent hover:bg-redAccentDark text-white font-extrabold text-sm px-8 py-4 rounded-full transition-all duration-300 shadow-lg shadow-redAccent/25 flex items-center gap-2">\r
                            <span>Book a Free Consultation</span> <i class="fas fa-arrow-right text-xs"></i>\r
                        </a>\r
                    </div>\r
                </div>\r
\r
                <!-- Right Hero Showcase Card (Extended Height to Fill Hero Gradient Section) -->\r
                <div class="lg:col-span-6 flex justify-center relative">\r
                    <div class="relative w-full max-w-lg lg:max-w-xl">\r
                        \r
                        <!-- Firm Solid Outer Card with Sharp Border & Bold Shadow -->\r
                        <div class="relative z-10 bg-slate-900 rounded-3xl overflow-hidden border-4 border-slate-900 shadow-[0_25px_60px_rgba(0,0,0,0.35)] ring-1 ring-black/10">\r
                            \r
                            <!-- Rotating Image Container (Height Aligned to Bottom of Gradient Hero Section) -->\r
                            <div id="team-hero-rotator" class="relative w-full h-[510px] sm:h-[570px] lg:h-[595px] overflow-hidden bg-slate-950">\r
                                \r
                                <!-- Slide 1: Ashish Shrestha (CEO) -->\r
                                <div class="team-hero-slide opacity-100 absolute inset-0 w-full h-full transition-opacity duration-700 ease-in-out">\r
                                    <img src="./ashis_shrestha.jpg" alt="Ashish Shrestha" class="w-full h-full object-cover object-top" onerror="this.onerror=null; this.src='https://images.unsplash.com/photo-1560250097-0b93528c311a?auto=format&fit=crop&w=800&q=95';" />\r
                                    <div class="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/30 to-transparent"></div>\r
                                    <div class="absolute bottom-4 left-4 right-4 p-3.5 bg-slate-950/80 backdrop-blur-md border border-white/10 rounded-xl shadow-lg">\r
                                        <h3 class="text-sm sm:text-base font-extrabold text-white leading-tight">Ashish Shrestha</h3>\r
                                        <p class="text-xs text-rose-200/90 font-medium mt-0.5">Chief Executive Officer — DreamSky Education</p>\r
                                    </div>\r
                                </div>\r
\r
                                <!-- Slide 2: Amit Dhodari -->\r
                                <div class="team-hero-slide opacity-0 absolute inset-0 w-full h-full transition-opacity duration-700 ease-in-out">\r
                                    <img src="./amit_dhodari.jpg" alt="Amit Dhodari" class="w-full h-full object-cover object-top" onerror="this.onerror=null; this.src='https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=800&q=95';" />\r
                                    <div class="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/30 to-transparent"></div>\r
                                    <div class="absolute bottom-4 left-4 right-4 p-3.5 bg-slate-950/80 backdrop-blur-md border border-white/10 rounded-xl shadow-lg">\r
                                        <h3 class="text-sm sm:text-base font-extrabold text-white leading-tight">Amit Dhodari</h3>\r
                                        <p class="text-xs text-rose-200/90 font-medium mt-0.5">IELTS/PTE Instructor & USA, Canada Counselor</p>\r
                                    </div>\r
                                </div>\r
\r
                                <!-- Slide 3: Amisha Thapa -->\r
                                <div class="team-hero-slide opacity-0 absolute inset-0 w-full h-full transition-opacity duration-700 ease-in-out">\r
                                    <img src="./amisha_thapa.jpg" alt="Amisha Thapa" class="w-full h-full object-cover object-top" onerror="this.onerror=null; this.src='https://images.unsplash.com/photo-1573497019940-1c28c88b4f3e?auto=format&fit=crop&w=800&q=95';" />\r
                                    <div class="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/30 to-transparent"></div>\r
                                    <div class="absolute bottom-4 left-4 right-4 p-3.5 bg-slate-950/80 backdrop-blur-md border border-white/10 rounded-xl shadow-lg">\r
                                        <h3 class="text-sm sm:text-base font-extrabold text-white leading-tight">Amisha Thapa</h3>\r
                                        <p class="text-xs text-rose-200/90 font-medium mt-0.5">Documentation Officer & Front Desk Manager</p>\r
                                    </div>\r
                                </div>\r
\r
                                <!-- Slide 4: Dipshikha Dawadi -->\r
                                <div class="team-hero-slide opacity-0 absolute inset-0 w-full h-full transition-opacity duration-700 ease-in-out">\r
                                    <img src="./dipshikha_dawadi.jpg" alt="Dipshikha Dawadi" class="w-full h-full object-cover object-top" onerror="this.onerror=null; this.src='https://images.unsplash.com/photo-1567532939604-b6b5b0db2604?auto=format&fit=crop&w=800&q=95';" />\r
                                    <div class="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/30 to-transparent"></div>\r
                                    <div class="absolute bottom-4 left-4 right-4 p-3.5 bg-slate-950/80 backdrop-blur-md border border-white/10 rounded-xl shadow-lg">\r
                                        <h3 class="text-sm sm:text-base font-extrabold text-white leading-tight">Dipshikha Dawadi</h3>\r
                                        <p class="text-xs text-rose-200/90 font-medium mt-0.5">Education Counselor (Australia & New Zealand)</p>\r
                                    </div>\r
                                </div>\r
\r
                                <!-- Slide 5: Santona Khatri -->\r
                                <div class="team-hero-slide opacity-0 absolute inset-0 w-full h-full transition-opacity duration-700 ease-in-out">\r
                                    <img src="./santona_khatri.png" alt="Santona Khatri" class="w-full h-full object-cover object-top" onerror="this.onerror=null; this.src='https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=800&q=95';" />\r
                                    <div class="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/30 to-transparent"></div>\r
                                    <div class="absolute bottom-4 left-4 right-4 p-3.5 bg-slate-950/80 backdrop-blur-md border border-white/10 rounded-xl shadow-lg">\r
                                        <h3 class="text-sm sm:text-base font-extrabold text-white leading-tight">Santona Khatri</h3>\r
                                        <p class="text-xs text-rose-200/90 font-medium mt-0.5">Front Desk Officer & Student Support Desk</p>\r
                                    </div>\r
                                </div>\r
\r
                                <!-- Slide 6: Student Life 1 -->\r
                                <div class="team-hero-slide opacity-0 absolute inset-0 w-full h-full transition-opacity duration-700 ease-in-out">\r
                                    <img src="./assets/student life/student1.jpg" alt="Vibrant Student Life" class="w-full h-full object-cover object-center" onerror="this.onerror=null; this.src='https://images.unsplash.com/photo-1523240795612-9a054b0db644?auto=format&fit=crop&w=800&q=95';" />\r
                                    <div class="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/30 to-transparent"></div>\r
                                    <div class="absolute bottom-4 left-4 right-4 p-3.5 bg-slate-950/80 backdrop-blur-md border border-white/10 rounded-xl shadow-lg">\r
                                        <h3 class="text-sm sm:text-base font-extrabold text-white leading-tight">Vibrant Campus Life</h3>\r
                                        <p class="text-xs text-rose-200/90 font-medium mt-0.5">Global Student Community & Multicultural Campus Experience</p>\r
                                    </div>\r
                                </div>\r
\r
                                <!-- Slide 7: Student Life Camp -->\r
                                <div class="team-hero-slide opacity-0 absolute inset-0 w-full h-full transition-opacity duration-700 ease-in-out">\r
                                    <img src="./assets/student life/camp.jpg" alt="Campus Orientation" class="w-full h-full object-cover object-center" onerror="this.onerror=null; this.src='https://images.unsplash.com/photo-1517245386807-bb43f82c33c4?auto=format&fit=crop&w=800&q=95';" />\r
                                    <div class="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/30 to-transparent"></div>\r
                                    <div class="absolute bottom-4 left-4 right-4 p-3.5 bg-slate-950/80 backdrop-blur-md border border-white/10 rounded-xl shadow-lg">\r
                                        <h3 class="text-sm sm:text-base font-extrabold text-white leading-tight">Orientation & Leadership</h3>\r
                                        <p class="text-xs text-rose-200/90 font-medium mt-0.5">Student Induction Workshops & Career Guidance Seminars</p>\r
                                    </div>\r
                                </div>\r
\r
                                <!-- Slide 8: Engineering Opportunity -->\r
                                <div class="team-hero-slide opacity-0 absolute inset-0 w-full h-full transition-opacity duration-700 ease-in-out">\r
                                    <img src="./assets/opportunities/engineer.jpg" alt="Engineering Programs" class="w-full h-full object-cover object-center" onerror="this.onerror=null; this.src='https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=800&q=95';" />\r
                                    <div class="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/30 to-transparent"></div>\r
                                    <div class="absolute bottom-4 left-4 right-4 p-3.5 bg-slate-950/80 backdrop-blur-md border border-white/10 rounded-xl shadow-lg">\r
                                        <h3 class="text-sm sm:text-base font-extrabold text-white leading-tight">Engineering & Tech Pathways</h3>\r
                                        <p class="text-xs text-rose-200/90 font-medium mt-0.5">STEM Programs, Artificial Intelligence & Industrial Internships</p>\r
                                    </div>\r
                                </div>\r
\r
                                <!-- Slide 9: Medical Opportunity -->\r
                                <div class="team-hero-slide opacity-0 absolute inset-0 w-full h-full transition-opacity duration-700 ease-in-out">\r
                                    <img src="./assets/opportunities/doctor.jpg" alt="Healthcare Programs" class="w-full h-full object-cover object-center" onerror="this.onerror=null; this.src='https://images.unsplash.com/photo-1576091160399-112ba8d25d1d?auto=format&fit=crop&w=800&q=95';" />\r
                                    <div class="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/30 to-transparent"></div>\r
                                    <div class="absolute bottom-4 left-4 right-4 p-3.5 bg-slate-950/80 backdrop-blur-md border border-white/10 rounded-xl shadow-lg">\r
                                        <h3 class="text-sm sm:text-base font-extrabold text-white leading-tight">Healthcare & Medical Sciences</h3>\r
                                        <p class="text-xs text-rose-200/90 font-medium mt-0.5">Nursing, Public Health & Clinical Research Opportunities</p>\r
                                    </div>\r
                                </div>\r
\r
                                <!-- Slide 10: Academic Collaboration -->\r
                                <div class="team-hero-slide opacity-0 absolute inset-0 w-full h-full transition-opacity duration-700 ease-in-out">\r
                                    <img src="./assets/student life/studentere.jpg" alt="Academic Collaboration" class="w-full h-full object-cover object-center" onerror="this.onerror=null; this.src='https://images.unsplash.com/photo-1522071820081-009f0129c71c?auto=format&fit=crop&w=800&q=95';" />\r
                                    <div class="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/30 to-transparent"></div>\r
                                    <div class="absolute bottom-4 left-4 right-4 p-3.5 bg-slate-950/80 backdrop-blur-md border border-white/10 rounded-xl shadow-lg">\r
                                        <h3 class="text-sm sm:text-base font-extrabold text-white leading-tight">Collaborative Learning</h3>\r
                                        <p class="text-xs text-rose-200/90 font-medium mt-0.5">Global Research Projects & Interactive Classroom Discussions</p>\r
                                    </div>\r
                                </div>\r
\r
                                <!-- Slide 11: Global Research -->\r
                                <div class="team-hero-slide opacity-0 absolute inset-0 w-full h-full transition-opacity duration-700 ease-in-out">\r
                                    <img src="./assets/opportunities/0bbd51b0158c6fd07bc44477a7886c53.jpg" alt="Post Graduate Research" class="w-full h-full object-cover object-center" onerror="this.onerror=null; this.src='https://images.unsplash.com/photo-1434030216411-0b793f4b4173?auto=format&fit=crop&w=800&q=95';" />\r
                                    <div class="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/30 to-transparent"></div>\r
                                    <div class="absolute bottom-4 left-4 right-4 p-3.5 bg-slate-950/80 backdrop-blur-md border border-white/10 rounded-xl shadow-lg">\r
                                        <h3 class="text-sm sm:text-base font-extrabold text-white leading-tight">Higher Education & Research</h3>\r
                                        <p class="text-xs text-rose-200/90 font-medium mt-0.5">Post-Graduate Fellowships & University Partnerships</p>\r
                                    </div>\r
                                </div>\r
\r
                                <!-- Slide 12: Australian Destination Life -->\r
                                <div class="team-hero-slide opacity-0 absolute inset-0 w-full h-full transition-opacity duration-700 ease-in-out">\r
                                    <img src="./assets/destinations/australia/heritage/australia_hero_fresh.jpg" alt="Australian Destinations" class="w-full h-full object-cover object-center" onerror="this.onerror=null; this.src='https://images.unsplash.com/photo-1506973035872-a4ec16b8e8d9?auto=format&fit=crop&w=800&q=95';" />\r
                                    <div class="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/30 to-transparent"></div>\r
                                    <div class="absolute bottom-4 left-4 right-4 p-3.5 bg-slate-950/80 backdrop-blur-md border border-white/10 rounded-xl shadow-lg">\r
                                        <h3 class="text-sm sm:text-base font-extrabold text-white leading-tight">Australian Campus Experience</h3>\r
                                        <p class="text-xs text-rose-200/90 font-medium mt-0.5">World Class Infrastructure & Post-Study Work Visa Pathways</p>\r
                                    </div>\r
                                </div>\r
\r
                            </div>\r
\r
                            <!-- Carousel Rotation Script -->\r
                            <script>\r
                                document.addEventListener("DOMContentLoaded", () => {\r
                                    const slides = document.querySelectorAll('.team-hero-slide');\r
                                    if (slides.length === 0) return;\r
                                    let activeIdx = 0;\r
                                    setInterval(() => {\r
                                        slides[activeIdx].classList.remove('opacity-100');\r
                                        slides[activeIdx].classList.add('opacity-0');\r
                                        activeIdx = (activeIdx + 1) % slides.length;\r
                                        slides[activeIdx].classList.remove('opacity-0');\r
                                        slides[activeIdx].classList.add('opacity-100');\r
                                    }, 3500);\r
                                });\r
                            <\/script>\r
\r
                        </div>\r
\r
                    </div>\r
                </div>\r
\r
            </div>\r
        </div>\r
    </section>\r
\r
    <!-- ============================================================\r
    3. EXECUTIVE LEADERSHIP CARD — Matches Reference Image 2nd Block\r
    ============================================================ -->\r
    <section class="py-20 bg-white">\r
        <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">\r
            \r
            <!-- Container Card (Enlarged) -->\r
            <div class="group rounded-[40px] bg-white border border-red-100 shadow-[0_25px_65px_rgba(220,38,38,0.08)] hover:border-red-300 hover:shadow-[0_35px_80px_rgba(220,38,38,0.16)] hover:-translate-y-1.5 transition-all duration-500 p-6 sm:p-10 lg:p-12 relative overflow-hidden">\r
                <div class="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">\r
                    \r
                    <!-- Left Photo Card — Covers Top to Bottom with Little Spacing -->\r
                    <div class="lg:col-span-5 flex flex-col">\r
                        <div class="relative rounded-[32px] overflow-hidden shadow-2xl border-4 border-white group-hover:border-red-200 bg-slate-900 transition-all duration-500 h-full flex flex-col justify-between min-h-[480px] sm:min-h-[560px]">\r
                            <img src="./ashis_shrestha.jpg" alt="Ashish Shrestha - CEO" class="w-full h-full object-cover object-top group-hover:scale-105 transition-transform duration-700 ease-out absolute inset-0" onerror="this.onerror=null; this.src='https://images.unsplash.com/photo-1560250097-0b93528c311a?auto=format&fit=crop&w=800&q=95';" />\r
                            \r
                            <!-- Bottom Overlay Badge -->\r
                            <div class="relative z-10 mt-auto p-6 bg-gradient-to-t from-black/90 via-black/40 to-transparent text-white">\r
                                <span class="bg-redAccent text-white font-black text-[10px] px-3.5 py-1 rounded-full uppercase tracking-wider shadow-md">CEO & FOUNDER</span>\r
                                <h4 class="text-2xl font-black mt-2 text-white">Ashish Shrestha</h4>\r
                                <p class="text-xs text-gray-300 font-medium">Dream Sky Education Consultancy</p>\r
                            </div>\r
                        </div>\r
                    </div>\r
\r
                    <!-- Right CEO Content & Stats -->\r
                    <div class="lg:col-span-7 flex flex-col justify-between space-y-7">\r
                        <div>\r
                            <h2 class="text-4xl sm:text-5xl lg:text-6xl font-black text-[#0A0A0A] tracking-tight leading-tight">\r
                                Chief Executive <span class="text-redAccent">Officer</span>\r
                            </h2>\r
                            <div class="mt-3">\r
                                <h3 class="text-2xl sm:text-3xl font-black text-blue-600 tracking-tight">Ashish Shrestha</h3>\r
                                <p class="text-xs sm:text-sm text-gray-500 font-bold mt-1">Founder & CEO, DreamSky Education</p>\r
                            </div>\r
                        </div>\r
\r
                        <p class="text-gray-600 text-base sm:text-lg lg:text-xl leading-relaxed font-normal">\r
                            I bring a strong foundation in accounting and financial management into strategic leadership. Beginning my career in accounts, I developed sharp analytical skills, financial discipline, and operational precision—qualities which I now leverage to drive consultancy performance and student success. As CEO, I oversee operations, team performance, compliance, and student advisory services, ensuring streamlined processes and high visa success outcomes.\r
                        </p>\r
\r
                        <!-- Quote Box with Cursive Signature -->\r
                        <div class="p-5 rounded-2xl bg-red-50/40 border border-red-100 flex flex-col sm:flex-row items-center justify-between gap-4">\r
                            <div class="flex items-start gap-3">\r
                                <span class="text-redAccent text-3xl font-serif font-black leading-none">“</span>\r
                                <p class="text-xs sm:text-sm font-semibold text-gray-700 italic">\r
                                    Education changes lives. We simply open the doors.\r
                                </p>\r
                            </div>\r
                            <span class="font-cursive text-3xl text-redAccent font-bold shrink-0 pr-2">\r
                                Ashish Shrestha\r
                            </span>\r
                        </div>\r
\r
                    </div>\r
                </div>\r
            </div>\r
\r
        </div>\r
    </section>\r
\r
    <!-- ============================================================\r
    4. EXPERT COUNSELORS SECTION — Matches Reference Bottom Cards\r
    ============================================================ -->\r
    <section class="py-20 bg-slate-50/60">\r
        <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">\r
            \r
            <!-- Section Header -->\r
            <div class="mb-16 text-center max-w-3xl mx-auto">\r
                <span class="inline-block bg-red-50 text-redAccent border border-red-100 font-bold text-xs px-4 py-1.5 rounded-full uppercase tracking-wider mb-2">\r
                    OUR LEADERSHIP TEAM\r
                </span>\r
                <h2 class="text-3xl sm:text-5xl font-black text-[#0A0A0A] tracking-tight">\r
                    Meet Our <span class="text-redAccent">Team</span>\r
                </h2>\r
                <p class="text-gray-500 max-w-2xl mx-auto mt-2 text-sm sm:text-base font-normal">\r
                    Our team of certified counselors and education specialists are here to guide you at every step.\r
                </p>\r
            </div>\r
\r
            <!-- Counselors Grid — 2 Rows Layout (Row 1: 3 Cards, Row 2: 2 Cards Centered) -->\r
            <div class="max-w-6xl mx-auto">\r
                \r
                <!-- Row 1: 3 Staff Cards -->\r
                <div class="grid grid-cols-1 md:grid-cols-3 gap-8 mb-8">\r
                    \r
                    <!-- 1. Santona Khatri -->\r
                    <div class="group bg-white rounded-[32px] border border-gray-100 p-8 sm:p-10 text-center shadow-lg hover:shadow-2xl hover:border-red-300 hover:-translate-y-2 transition-all duration-300 flex flex-col justify-between">\r
                        <div>\r
                            <div class="w-36 h-36 sm:w-40 sm:h-40 rounded-full mx-auto mb-6 relative overflow-hidden bg-slate-900 border-4 border-white shadow-xl ring-4 ring-red-100 group-hover:scale-105 transition-transform duration-500">\r
                                <img src="./santona_khatri.png" alt="Santona Khatri" class="w-full h-full object-cover object-top" onerror="this.onerror=null; this.src='https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=600&q=95';" />\r
                            </div>\r
                            <h4 class="text-xl sm:text-2xl font-black text-[#0A0A0A] tracking-tight">Santona Khatri</h4>\r
                            <p class="text-xs font-extrabold text-redAccent tracking-wider uppercase mt-2 mb-8">Front Desk Officer</p>\r
                        </div>\r
\r
                        <a href="tel:+9779768987159" class="w-full py-3.5 px-6 rounded-full border-2 border-red-200 text-redAccent hover:bg-redAccent hover:text-white font-black text-sm transition-all duration-300 flex items-center justify-center gap-2.5 shadow-sm hover:shadow-md" target="_blank" rel="noopener noreferrer">\r
                            <i class="fas fa-phone-alt text-xs"></i> <span>9768987159</span>\r
                        </a>\r
                    </div>\r
\r
                    <!-- 2. Amisha Thapa -->\r
                    <div class="group bg-white rounded-[32px] border border-gray-100 p-8 sm:p-10 text-center shadow-lg hover:shadow-2xl hover:border-red-300 hover:-translate-y-2 transition-all duration-300 flex flex-col justify-between">\r
                        <div>\r
                            <div class="w-36 h-36 sm:w-40 sm:h-40 rounded-full mx-auto mb-6 relative overflow-hidden bg-slate-900 border-4 border-white shadow-xl ring-4 ring-red-100 group-hover:scale-105 transition-transform duration-500">\r
                                <img src="./amisha_thapa.jpg" alt="Amisha Thapa" class="w-full h-full object-cover object-top" onerror="this.onerror=null; this.src='https://images.unsplash.com/photo-1573497019940-1c28c88b4f3e?auto=format&fit=crop&w=600&q=95';" />\r
                            </div>\r
                            <h4 class="text-xl sm:text-2xl font-black text-[#0A0A0A] tracking-tight">Amisha Thapa</h4>\r
                            <p class="text-xs font-extrabold text-redAccent tracking-wider uppercase mt-2 mb-8">Documentation Officer & Front Desk Manager</p>\r
                        </div>\r
\r
                        <a href="tel:+9779768987158" class="w-full py-3.5 px-6 rounded-full border-2 border-red-200 text-redAccent hover:bg-redAccent hover:text-white font-black text-sm transition-all duration-300 flex items-center justify-center gap-2.5 shadow-sm hover:shadow-md" target="_blank" rel="noopener noreferrer">\r
                            <i class="fas fa-phone-alt text-xs"></i> <span>9768987158</span>\r
                        </a>\r
                    </div>\r
\r
                    <!-- 3. Amit Dhodari -->\r
                    <div class="group bg-white rounded-[32px] border border-gray-100 p-8 sm:p-10 text-center shadow-lg hover:shadow-2xl hover:border-red-300 hover:-translate-y-2 transition-all duration-300 flex flex-col justify-between">\r
                        <div>\r
                            <div class="w-36 h-36 sm:w-40 sm:h-40 rounded-full mx-auto mb-6 relative overflow-hidden bg-slate-900 border-4 border-white shadow-xl ring-4 ring-red-100 group-hover:scale-105 transition-transform duration-500">\r
                                <img src="./amit_dhodari.jpg" alt="Amit Dhodari" class="w-full h-full object-cover object-top" onerror="this.onerror=null; this.src='https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=600&q=95';" />\r
                            </div>\r
                            <h4 class="text-xl sm:text-2xl font-black text-[#0A0A0A] tracking-tight">Amit Dhodari</h4>\r
                            <p class="text-xs font-extrabold text-redAccent tracking-wider uppercase mt-2 mb-8">IELTS/PTE Instructor & USA, Canada Counselor</p>\r
                        </div>\r
\r
                        <a href="tel:+9779768987160" class="w-full py-3.5 px-6 rounded-full border-2 border-red-200 text-redAccent hover:bg-redAccent hover:text-white font-black text-sm transition-all duration-300 flex items-center justify-center gap-2.5 shadow-sm hover:shadow-md" target="_blank" rel="noopener noreferrer">\r
                            <i class="fas fa-phone-alt text-xs"></i> <span>9768987160</span>\r
                        </a>\r
                    </div>\r
\r
                </div>\r
\r
                <!-- Row 2: 2 Staff Cards (Centered) -->\r
                <div class="grid grid-cols-1 md:grid-cols-2 gap-8 max-w-4xl mx-auto">\r
                    \r
                    <!-- 4. Vaibhav Joshi -->\r
                    <div class="group bg-white rounded-[32px] border border-gray-100 p-8 sm:p-10 text-center shadow-lg hover:shadow-2xl hover:border-red-300 hover:-translate-y-2 transition-all duration-300 flex flex-col justify-between">\r
                        <div>\r
                            <div class="w-36 h-36 sm:w-40 sm:h-40 rounded-full mx-auto mb-6 relative overflow-hidden bg-slate-100 border-4 border-white shadow-xl ring-4 ring-red-100 group-hover:scale-105 transition-transform duration-500 flex items-center justify-center">\r
                                <svg class="w-24 h-24 sm:w-28 sm:h-28 text-slate-400 fill-current mt-3" viewBox="0 0 24 24">\r
                                    <path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z"/>\r
                                </svg>\r
                            </div>\r
                            <h4 class="text-xl sm:text-2xl font-black text-[#0A0A0A] tracking-tight">Vaibhav Joshi</h4>\r
                            <p class="text-xs font-extrabold text-redAccent tracking-wider uppercase mt-2 mb-8">Counsellor (UK)</p>\r
                        </div>\r
\r
                        <a href="tel:+9779768987161" class="w-full py-3.5 px-6 rounded-full border-2 border-red-200 text-redAccent hover:bg-redAccent hover:text-white font-black text-sm transition-all duration-300 flex items-center justify-center gap-2.5 shadow-sm hover:shadow-md" target="_blank" rel="noopener noreferrer">\r
                            <i class="fas fa-phone-alt text-xs"></i> <span>9768987161</span>\r
                        </a>\r
                    </div>\r
\r
                    <!-- 5. Dipshikha Dawadi -->\r
                    <div class="group bg-white rounded-[32px] border border-gray-100 p-8 sm:p-10 text-center shadow-lg hover:shadow-2xl hover:border-red-300 hover:-translate-y-2 transition-all duration-300 flex flex-col justify-between">\r
                        <div>\r
                            <div class="w-36 h-36 sm:w-40 sm:h-40 rounded-full mx-auto mb-6 relative overflow-hidden bg-slate-900 border-4 border-white shadow-xl ring-4 ring-red-100 group-hover:scale-105 transition-transform duration-500">\r
                                <img src="./dipshikha_dawadi.jpg" alt="Dipshikha Dawadi" class="w-full h-full object-cover object-top" onerror="this.onerror=null; this.src='https://images.unsplash.com/photo-1567532939604-b6b5b0db2604?auto=format&fit=crop&w=600&q=95';" />\r
                            </div>\r
                            <h4 class="text-xl sm:text-2xl font-black text-[#0A0A0A] tracking-tight">Dipshikha Dawadi</h4>\r
                            <p class="text-xs font-extrabold text-redAccent tracking-wider uppercase mt-2 mb-8">Counsellor (Australia & New Zealand)</p>\r
                        </div>\r
\r
                        <a href="tel:+9779768987157" class="w-full py-3.5 px-6 rounded-full border-2 border-red-200 text-redAccent hover:bg-redAccent hover:text-white font-black text-sm transition-all duration-300 flex items-center justify-center gap-2.5 shadow-sm hover:shadow-md" target="_blank" rel="noopener noreferrer">\r
                            <i class="fas fa-phone-alt text-xs"></i> <span>9768987157</span>\r
                        </a>\r
                    </div>\r
\r
                </div>\r
\r
            </div>\r
        </div>\r
    </section>\r
\r
    <!-- ============================================================\r
    5. FOOTER — Corporate Blue Brand Gradient Footer (Matches Landing Page 1:1)\r
    ============================================================ -->\r
    <footer class="slim-footer py-14">\r
        <!-- Top Royal Blue & Red Brand Line -->\r
        <div class="h-1 w-full bg-gradient-to-r from-blue-600 via-redAccent to-blue-500 absolute top-0 left-0 right-0"></div>\r
\r
        <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">\r
            <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-10 pb-12 border-b border-white/10">\r
                \r
                <!-- Col 1: Brand, Bio & Accreditations (4 cols) -->\r
                <div class="lg:col-span-4 space-y-4">\r
                    <div class="flex items-center gap-3">\r
                        <img src="./Dream Sky Logo.jpeg" alt="DreamSky" class="w-11 h-11 rounded-xl object-contain bg-white p-1 shadow-md border border-white/20" />\r
                        <div class="text-white font-black text-xl leading-tight tracking-tight">Dream<span class="text-blue-600">Sky</span></div>\r
                    </div>\r
                    <p class="text-xs text-gray-300 leading-relaxed font-normal">\r
                        Nepal's premier education consultancy empowering students with admissions, visa guidance, test prep (IELTS/PTE), and post-arrival support for top global universities.\r
                    </p>\r
                    \r
                    <!-- Govt Approval Badges -->\r
                    <div class="flex flex-wrap items-center gap-2 pt-1">\r
                        <span class="bg-blue-900/60 text-blue-200 border border-blue-700/50 text-[10px] font-semibold px-2.5 py-1 rounded-md">\r
                            <i class="fas fa-check-circle text-blue-400 mr-1"></i> MOEST Approved\r
                        </span>\r
                        <span class="bg-red-900/40 text-red-200 border border-red-700/40 text-[10px] font-semibold px-2.5 py-1 rounded-md">\r
                            <i class="fas fa-shield-alt text-red-400 mr-1"></i> TITI Certified\r
                        </span>\r
                    </div>\r
\r
                    <!-- Social Icons (Facebook, Instagram & TikTok Only) -->\r
                    <div class="flex gap-2.5 pt-2">\r
                        <a href="#" class="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center text-gray-300 hover:bg-redAccent hover:text-white transition-all duration-300 text-xs shadow-sm" title="Facebook"><i class="fab fa-facebook-f"></i></a>\r
                        <a href="#" class="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center text-gray-300 hover:bg-redAccent hover:text-white transition-all duration-300 text-xs shadow-sm" title="Instagram"><i class="fab fa-instagram"></i></a>\r
                        <a href="#" class="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center text-gray-300 hover:bg-redAccent hover:text-white transition-all duration-300 text-xs shadow-sm" title="TikTok"><i class="fab fa-tiktok"></i></a>\r
                    </div>\r
                </div>\r
\r
                <!-- Col 2: Navigation Links (2 cols) -->\r
                <div class="lg:col-span-2 space-y-3">\r
                    <h4 class="text-xs font-bold text-white uppercase tracking-wider border-b border-blue-500/30 pb-2 inline-block">Quick Links</h4>\r
                    <ul class="space-y-2 text-xs text-gray-300 font-medium">\r
                        <li><a  href="/#home" class="hover:text-blue-400 transition flex items-center gap-1.5"><i class="fas fa-chevron-right text-[8px] text-blue-500"></i> Home</a></li>\r
                        <li><a  href="/mission-vision" class="hover:text-blue-400 transition flex items-center gap-1.5"><i class="fas fa-chevron-right text-[8px] text-blue-500"></i> Mission & Vision</a></li>\r
                        <li><a  href="/team" class="hover:text-blue-400 transition flex items-center gap-1.5"><i class="fas fa-chevron-right text-[8px] text-blue-500"></i> Our Team</a></li>\r
                        <li><a  href="/#destinations" class="hover:text-blue-400 transition flex items-center gap-1.5"><i class="fas fa-chevron-right text-[8px] text-blue-500"></i> Destinations</a></li>\r
                        <li><a  href="/#partners" class="hover:text-blue-400 transition flex items-center gap-1.5"><i class="fas fa-chevron-right text-[8px] text-blue-500"></i> Universities</a></li>\r
                        <li><a  href="/#journey" class="hover:text-blue-400 transition flex items-center gap-1.5"><i class="fas fa-chevron-right text-[8px] text-blue-500"></i> Study Journey</a></li>\r
                        <li><a  href="/#contact" class="hover:text-blue-400 transition flex items-center gap-1.5"><i class="fas fa-chevron-right text-[8px] text-blue-500"></i> Contact Us</a></li>\r
                    </ul>\r
                </div>\r
\r
                <!-- Col 3: Study Destinations (3 cols) -->\r
                <div class="lg:col-span-3 space-y-3">\r
                    <h4 class="text-xs font-bold text-white uppercase tracking-wider border-b border-blue-500/30 pb-2 inline-block">Top Countries</h4>\r
                    <ul class="space-y-2 text-xs text-gray-300 font-medium">\r
                        <li><a  href="/australia" class="hover:text-blue-400 transition flex items-center gap-2">🇦🇺 Study in Australia</a></li>\r
                        <li><a  href="/canada" class="hover:text-blue-400 transition flex items-center gap-2">🇨🇦 Study in Canada</a></li>\r
                        <li><a  href="/uk" class="hover:text-blue-400 transition flex items-center gap-2">🇬🇧 Study in United Kingdom</a></li>\r
                        <li><a  href="/usa" class="hover:text-blue-400 transition flex items-center gap-2">🇺🇸 Study in United States</a></li>\r
                        <li><a  href="/newzealand" class="hover:text-blue-400 transition flex items-center gap-2">🇳🇿 Study in New Zealand</a></li>\r
                    </ul>\r
                </div>\r
\r
                <!-- Col 4: Central Office & Support Hours (3 cols) -->\r
                <div class="lg:col-span-3 space-y-3">\r
                    <h4 class="text-xs font-bold text-white uppercase tracking-wider border-b border-blue-500/30 pb-2 inline-block">Headquarters</h4>\r
                    <ul class="space-y-2.5 text-xs text-gray-300">\r
                        <li class="flex items-start gap-2.5">\r
                            <div class="w-6 h-6 rounded-md bg-blue-900/60 border border-blue-700/50 flex items-center justify-center text-blue-400 text-[10px] shrink-0 mt-0.5"><i class="fas fa-map-marker-alt"></i></div>\r
                            <a href="https://maps.app.goo.gl/4uaCbrnNGFcTqChk9" target="_blank" rel="noopener noreferrer" class="hover:text-blue-400 transition underline underline-offset-2">2nd Floor, KL Tower, Boudhanath Sadak, Kathmandu 44600</a>\r
                        </li>\r
                        <li class="flex items-center gap-2.5">\r
                            <div class="w-6 h-6 rounded-md bg-blue-900/40 border border-blue-700/40 flex items-center justify-center text-blue-400 text-[10px] shrink-0"><i class="fas fa-phone-alt"></i></div>\r
                            <a href="tel:015928292" class="hover:text-white transition" target="_blank" rel="noopener noreferrer">01-5928292</a>\r
                        </li>\r
                        <li class="flex items-center gap-2.5">\r
                            <div class="w-6 h-6 rounded-md bg-emerald-900/40 border border-emerald-700/40 flex items-center justify-center text-emerald-400 text-[10px] shrink-0"><i class="fab fa-whatsapp"></i></div>\r
                            <a href="https://wa.me/9779768987156?text=Hello%20Dream%20Sky,%20I%20am%20interested%20in%20studying%20abroad." target="_blank" rel="noopener noreferrer" class="hover:text-emerald-400 transition">+977 9768987156 (Chat on WhatsApp)</a>\r
                        </li>\r
                        <li class="flex items-center gap-2.5">\r
                            <div class="w-6 h-6 rounded-md bg-blue-900/60 border border-blue-700/50 flex items-center justify-center text-blue-400 text-[10px] shrink-0"><i class="fas fa-envelope"></i></div>\r
                            <a href="mailto:info@dreamsky.edu.np" class="hover:text-white transition" target="_blank" rel="noopener noreferrer">info@dreamsky.edu.np</a>\r
                        </li>\r
                        <li class="flex items-center gap-2.5 text-[11px] text-gray-400 pt-1">\r
                            <i class="far fa-clock text-amber-400 text-xs"></i>\r
                            <span>Sun – Fri: 7:00 AM – 6:00 PM</span>\r
                        </li>\r
                    </ul>\r
                </div>\r
\r
            </div>\r
\r
            <!-- Bottom Copyright Bar -->\r
            <div class="pt-6 flex flex-col sm:flex-row justify-between items-center gap-3 text-[11px] text-gray-400">\r
                <div>&copy; 2026 Dream Sky Education Consultancy. All rights reserved.</div>\r
                <div class="flex items-center gap-5 font-medium">\r
                    <a  href="/privacy" class="hover:text-white transition">Privacy Policy</a>\r
                    <a  href="/terms" class="hover:text-white transition">Terms of Service</a>\r
                    <a href="#" class="w-8 h-8 rounded-xl bg-redAccent/30 hover:bg-redAccent text-rose-200 hover:text-white border border-rose-500/40 flex items-center justify-center transition-all duration-300" title="Back to top">\r
                        <i class="fas fa-arrow-up text-xs"></i>\r
                    </a>\r
                </div>\r
            </div>\r
        </div>\r
    </footer>\r
\r
    <!-- ============================================================\r
    JAVASCRIPT ENGINE — Mobile Navigation & Interactions\r
    ============================================================ -->\r
    <script>\r
        const hamburger = document.getElementById('hamburger');\r
        const mobileMenu = document.getElementById('mobileMenu');\r
        const mobileOverlay = document.getElementById('mobileOverlay');\r
\r
        function toggleMobile() {\r
            if (mobileMenu && mobileOverlay) {\r
                mobileMenu.classList.toggle('open');\r
                mobileOverlay.classList.toggle('active');\r
                document.body.style.overflow = mobileMenu.classList.contains('open') ? 'hidden' : '';\r
            }\r
        }\r
\r
        if (hamburger) hamburger.addEventListener('click', toggleMobile);\r
        if (mobileOverlay) mobileOverlay.addEventListener('click', toggleMobile);\r
        document.querySelectorAll('.mobile-menu a').forEach(link => {\r
            link.addEventListener('click', toggleMobile);\r
        });\r
    <\/script>\r
\r
    
<!-- Header Glass Scroll Listener (Transitions exactly when scrolling past Hero Section) -->\r
    <script>\r
        (function() {\r
            const header = document.getElementById('header');\r
            const heroSection = document.getElementById('home') || document.querySelector('section');\r
            function updateHeaderScroll() {\r
                if (!header) return;\r
                const heroHeight = heroSection ? heroSection.offsetHeight : 600;\r
                const headerHeight = header.offsetHeight || 80;\r
                const threshold = Math.max(100, heroHeight - headerHeight);\r
                if (window.scrollY > threshold) {\r
                    header.classList.add('scrolled');\r
                } else {\r
                    header.classList.remove('scrolled');\r
                }\r
            }\r
            window.addEventListener('scroll', updateHeaderScroll);\r
            window.addEventListener('resize', updateHeaderScroll);\r
            updateHeaderScroll();\r
        })();\r
    <\/script>\r
\r

    <script>window.__DREAMSKY_ROUTE__ = "/team";<\/script>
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
</body>\r
</html>\r
\r
`;export{e as default};