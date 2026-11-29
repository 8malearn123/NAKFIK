import type { Config } from "tailwindcss";

export default {
  darkMode: ["class"],
  content: ["./pages/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./app/**/*.{ts,tsx}", "./src/**/*.{ts,tsx}"],
  prefix: "",
  theme: {
    container: {
      center: true,
      padding: "2rem",
      screens: {
        "2xl": "1400px",
      },
    },
    extend: {
      fontFamily: {
        cairo: ["Cairo", "sans-serif"],
        inter: ["Inter", "sans-serif"],
        // عناوين الصفحة الرئيسية: كوفي هندسي قريب من حروف شعار نكفيك
        kufi: ["Reem Kufi", "Cairo", "sans-serif"],
        // أسماء الضيوف على البطاقات بخط الرقعة كأنها مكتوبة باليد
        ruqaa: ["Aref Ruqaa", "Amiri", "serif"],
        // عناوين الصفحة الرئيسية: خط الهوية نفسه (Cairo للعربية وInter للأرقام واللاتينية)
        landing: ["Inter", "Cairo", "sans-serif"],
        // نماذج شاشات المنصة داخل الصفحة الرئيسية تُعرض بخط الشاشات الداخلية نفسه
        app: ["Inter", "Cairo", "sans-serif"],
      },
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        teal: {
          DEFAULT: "hsl(var(--teal))",
          foreground: "hsl(var(--teal-foreground))",
        },
        gold: {
          DEFAULT: "hsl(var(--gold))",
          foreground: "hsl(var(--gold-foreground))",
        },
        night: {
          DEFAULT: "hsl(var(--night))",
          raised: "hsl(var(--night-raised))",
        },
        // ألوان الصفحة الرئيسية: نفس قيم النمط الناعم في الشاشات الداخلية
        lp: {
          canvas: "#F6F5F8",
          ink: "#1C1524",
          heading: "#24132F",
          muted: "#6B6573",
          line: "rgb(36 19 47 / 0.09)",
        },
        "purple-deep": "hsl(var(--purple-deep))",
        "purple-light": "hsl(var(--purple-light))",
        "purple-glow": "hsl(var(--purple-glow))",
        // Official Nakvik brand palette
        brand: {
          purple: {
            DEFAULT: "hsl(var(--brand-purple))",
            foreground: "hsl(var(--brand-purple-foreground))",
          },
          brick: {
            DEFAULT: "hsl(var(--brand-brick))",
            foreground: "hsl(var(--brand-brick-foreground))",
          },
          gold: {
            DEFAULT: "hsl(var(--brand-gold))",
            foreground: "hsl(var(--brand-gold-foreground))",
          },
          teal: {
            DEFAULT: "hsl(var(--brand-teal))",
            foreground: "hsl(var(--brand-teal-foreground))",
          },
          rose: "hsl(var(--brand-rose))",
          sand: "hsl(var(--brand-sand))",
          sage: "hsl(var(--brand-sage))",
          mauve: "hsl(var(--brand-mauve))",
        },
        sidebar: {
          DEFAULT: "hsl(var(--sidebar-background))",
          foreground: "hsl(var(--sidebar-foreground))",
          primary: "hsl(var(--sidebar-primary))",
          "primary-foreground": "hsl(var(--sidebar-primary-foreground))",
          accent: "hsl(var(--sidebar-accent))",
          "accent-foreground": "hsl(var(--sidebar-accent-foreground))",
          border: "hsl(var(--sidebar-border))",
          ring: "hsl(var(--sidebar-ring))",
        },
      },
      boxShadow: {
        soft: "var(--shadow-soft)",
        "soft-lg": "var(--shadow-soft-lg)",
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
        xl: "1rem",
        "2xl": "1.25rem",
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
        "fade-up": {
          from: { opacity: "0", transform: "translateY(20px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        "fade-in": {
          from: { opacity: "0" },
          to: { opacity: "1" },
        },
        float: {
          "0%, 100%": { transform: "translateY(0)" },
          "50%": { transform: "translateY(-10px)" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
        "fade-up": "fade-up 0.6s ease-out forwards",
        "fade-in": "fade-in 0.4s ease-out forwards",
        float: "float 3s ease-in-out infinite",
      },
    },
  },
  plugins: [require("tailwindcss-animate")],
} satisfies Config;
