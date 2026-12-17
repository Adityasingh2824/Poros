"use client";
import { useEffect, useRef } from "react";
import { useTrip } from "./TripContext";
import { Brand, PlanButton } from "./Navigation";

const clamp = (n: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, n));
const ease = (n: number) => n * n * (3 - 2 * n);
const lerp = (a: number, b: number, n: number) => a + (b - a) * n;
type Stop = [number, number, number];

export function OceanEnvironment({ children }: { children: React.ReactNode }) {
  return (
    <div className="ocean">
      <svg aria-hidden="true" className="route-chart">
        <path
          id="sea-route"
          fill="none"
          stroke="white"
          strokeWidth="2"
          strokeDasharray="8 11"
          strokeLinecap="round"
        />
      </svg>
      {children}
    </div>
  );
}

// Each stop is in document space. The boat follows native scrolling on a separate layer.
// Its size and its screen position come from the same measured scene intervals.
export function GuidingBoat() {
  const { card: country, trip, audio, sample } = useTrip();
  const journalOnly = !!trip.to && !sample;
  const boat = useRef<HTMLDivElement>(null);
  const destination = useRef(country.id);
  useEffect(() => {
    destination.current = country.id;
  }, [country.id]);
  useEffect(() => {
    const node = boat.current!;
    node.style.width = "168px";
    const sections = Array.from(
      document.querySelectorAll<HTMLElement>(".scene"),
    );
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const hero = sections[0];
    let width = 0,
      height = 0,
      end = 0,
      frame = 0,
      points: Stop[] = [],
      last = scrollY,
      previous = 0;
    let scenes: number[] = [];
    const dusk = document.querySelector<HTMLElement>(".night-frame")!;
    const arrival = sections[5].parentElement!;
    const footer = dusk.querySelector("footer")!;
    let crossings: number[] = [];
    let parts: {
      el: HTMLElement;
      top: number;
      bottom: number;
      value: number;
    }[] = [];
    let heroHeight = 0,
      pricingTop = 0;
    const chapterSections = sections.slice(1, -1);
    function measure() {
      width = document.documentElement.clientWidth;
      height = window.innerHeight;
      end = Math.max(1, document.documentElement.scrollHeight - height);
      const mobile = width <= 760;
      const stacked = width <= 900 || (width <= 1120 && width / height <= 0.9);
      heroHeight = hero.offsetHeight;
      const startY = (mobile ? 0.934 : stacked ? 0.935 : 0.887) * heroHeight;
      const startSize = mobile
        ? Math.min(width * 0.245, 104)
        : Math.min(232, width * 0.143, hero.offsetHeight * 0.239);
      const bodySize = mobile
        ? Math.min(72, width * 0.105)
        : Math.min(144, width * 0.095);
      const boxes = sections.map((section) => section.getBoundingClientRect());
      scenes = boxes.map((box, i) =>
        i === 6
          ? end
          : box.top + scrollY + Math.max(0, (box.height - height) / 2),
      );
      pricingTop = boxes[5].top + scrollY;
      const dockY =
        boxes[6].top + scrollY + boxes[6].height * (mobile ? 0.799 : 0.835);
      points = [[startY, 0.5, startSize]];
      if (mobile) points.push([heroHeight + 28, 0.5, bodySize]);
      crossings = [];
      parts = [];
      const gap = parseFloat(
        getComputedStyle(chapterSections[0].querySelector(".spread")!)
          .columnGap,
      );
      const bend = mobile ? 0 : (Math.max(0, gap - bodySize) * 0.32) / width;
      chapterSections.forEach((section, i) => {
        const spread = section.querySelector<HTMLElement>(".spread")!;
        const top = boxes[i + 1].top + scrollY + spread.offsetTop;
        // Measure before transforms. An open checklist or a changed itinerary
        // can resize a page while the traveler is partway through the route.
        const panels = Array.from(spread.children, (child) => {
          const el = child as HTMLElement;
          const start = top + el.offsetTop;
          const part = {
            el,
            top: start,
            bottom: start + el.offsetHeight,
            value: -1,
          };
          parts.push(part);
          return part;
        });
        if (mobile) {
          const side = 0.935;
          const [chapter, panel] = panels;
          const middleSize = Math.min(width * 0.194, 97);
          const center = (chapter.bottom + panel.top) / 2 + middleSize * 0.28;
          if (i < 4) crossings.push(center);
          points.push(
            [chapter.top - 7, side, bodySize],
            [chapter.bottom + bodySize * 0.78, side, bodySize],
            [center, 0.5, middleSize],
            [panel.top - 5, side, bodySize],
            [panel.bottom + bodySize * 0.83, side, bodySize],
            [panel.bottom + bodySize * 0.83 + 76, 0.5, middleSize],
          );
        } else {
          const sign = i % 2 ? 1 : -1;
          points.push(
            [top, 0.5 + sign * bend, bodySize],
            [top + spread.offsetHeight * 0.52, 0.5, bodySize],
            [top + spread.offsetHeight, 0.5 - sign * bend, bodySize],
          );
        }
      });
      const sea = document.querySelector<SVGPathElement>("#sea-route");
      if (sea) {
        const bends = points.filter(([y]) => y <= pricingTop);
        const segments = bends.map(([y, x], i) => {
          if (!i) return "M" + x * width + " " + (y - heroHeight);
          const [prevY, prevX] = bends[i - 1];
          const dy = (y - prevY) / 3;
          return (
            "C" +
            [
              prevX * width,
              prevY + dy - heroHeight,
              x * width,
              y - dy - heroHeight,
              x * width,
              y - heroHeight,
            ].join(" ")
          );
        });
        sea.setAttribute("d", segments.join(" "));
      }
      points.push([
        dockY,
        mobile ? 0.645 : 0.695,
        mobile ? width * 0.22 : bodySize + 22,
      ]);
      last = clamp(scrollY, 0, end);
      draw();
    }
    function render(time: number) {
      frame = 0;
      const target = clamp(scrollY, 0, end);
      const dt = Math.min(60, Math.max(10, time - previous));
      previous = time;
      const diff = target - last;
      last =
        motion.matches || Math.abs(diff) < 0.25
          ? target
          : last + diff * (1 - Math.exp(-dt / 92));
      const first = points[0],
        final = points[points.length - 1];
      const startEase = ease(clamp(target / Math.max(1, heroHeight * 0.91)));
      const remaining = end - target;
      const dockEase = ease(clamp(1 - remaining / (height * 0.62)));
      // Hold the horizon in place while the water changes from turquoise to gold.
      const approach = 1 - (pricingTop - target) / height;
      const sunsetApproach = ease(clamp((approach - 0.06) / 0.57));
      arrival.style.setProperty(
        "--sunlight",
        String(ease(clamp((approach - 0.4) / 0.55))),
      );
      arrival.style.setProperty(
        "--horizon-shift",
        -clamp(pricingTop - target, 0, height) + "px",
      );
      let baseline = height * lerp(0.555, 0.904, sunsetApproach);
      // Let the boat slow in open water between stacked phone panels.
      for (const center of crossings) {
        const distance = target + baseline - center;
        const span = Math.min(270, height * 0.31);
        baseline -= distance * 0.96 * Math.exp(-((distance / span) ** 2));
      }
      const y = lerp(
        lerp(first[0], baseline, startEase),
        final[0] - end,
        dockEase,
      );
      const at = target + y;
      // The paper and the landscape move at different rates, tied to native
      // scroll distance so they reverse cleanly when scrolling back up.
      for (const part of parts) {
        const incoming = clamp(
          (part.top - target - height * 0.28) / (height * 0.78),
        );
        const outgoing = clamp(
          (target - part.bottom + height * 0.23) / (height * 0.31),
        );
        const travel = motion.matches ? 0 : ease(incoming) - ease(outgoing);
        if (part.value !== travel) {
          part.value = travel;
          part.el.style.setProperty("--entry", Math.abs(travel).toFixed(4));
          part.el.style.setProperty("--lift", travel.toFixed(4));
        }
      }
      const twilight = ease(clamp((0.55 - remaining / height) / 0.42));
      // Don't bring the final invitation up underneath the departing trip pass.
      const passBottom = parts[parts.length - 1].bottom - target;
      const welcome = ease(
        clamp((height * 0.13 - passBottom) / (height * 0.23)),
      );
      dusk.style.setProperty("--welcome", String(welcome));
      dusk.style.visibility = twilight === 0 ? "hidden" : "visible";
      dusk.style.opacity = String(twilight);
      dusk.style.transform =
        "translate3d(0," + -Math.min(remaining, height) + "px,0)";
      footer.style.transform =
        "translate3d(0," + Math.min(remaining, height) + "px,0)";
      dusk.inert = twilight < 0.55 || welcome < 0.5;
      let i = 0;
      while (i < points.length - 2 && points[i + 1][0] <= at) i++;
      const [a, x0, w0] = points[i],
        [b, x1, w1] = points[i + 1];
      const p = clamp((at - a) / Math.max(1, b - a)),
        u = ease(p);
      const x = lerp(x0, x1, u) * width;
      const size = lerp(
        w0,
        w1,
        x0 === x1
          ? u
          : w0 > w1
            ? ease(clamp(p * 1.6))
            : ease(clamp((p - 0.36) * 1.565)),
      );
      const pitch = motion.matches
        ? 0
        : clamp(diff * 0.032, -4, 4) * (1 - dockEase);
      node.style.transform =
        "translate3d(" +
        x +
        "px," +
        y +
        "px,0) translate(-50%,-100%) scale(" +
        size / 168 +
        ") rotate(" +
        pitch +
        "deg)";
      node.classList.toggle("docked", dockEase > 0.987);
      node.classList.toggle(
        "sailing",
        !motion.matches && Math.abs(diff) > 6 && dockEase < 0.987,
      );
      let scene = 0;
      while (scene < 5 && scenes[scene + 1] <= last) scene++;
      const progress = clamp(
        (last - scenes[scene]) / Math.max(1, scenes[scene + 1] - scenes[scene]),
      );
      audio.current?.environment(scene + progress, destination.current);
      if (scene === 0)
        hero.style.setProperty(
          "--sky-offset",
          motion.matches ? "0px" : Math.min(65, last * 0.095) + "px",
        );
      if (last !== target) draw();
    }
    function draw() {
      if (!frame) frame = requestAnimationFrame(render);
    }
    const watch = new ResizeObserver(measure);
    sections.forEach((el) => watch.observe(el));
    const visibility = new IntersectionObserver(
      (items) =>
        items.forEach((item) =>
          item.target.classList.toggle("away", !item.isIntersecting),
        ),
      { rootMargin: "80px" },
    );
    sections.forEach((el) => visibility.observe(el));
    measure();
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", draw, { passive: true });
    motion.addEventListener("change", draw);
    return () => {
      watch.disconnect();
      visibility.disconnect();
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", draw);
      cancelAnimationFrame(frame);
      motion.removeEventListener("change", draw);
    };
  }, [audio, journalOnly]);
  useEffect(() => {
    window.dispatchEvent(new Event("scroll"));
  }, [country.id]);
  return (
    <div className="guiding-boat" ref={boat} aria-hidden="true">
      <div className="reflection" />
      <div className="rock">
        {Array.from({ length: Math.min(trip.people - 1, 5) }, (_, i) => (
          <i
            key={i}
            className="bag"
            style={{
              left: 30 + i * 7 + "%",
              background: [
                "#077789",
                "#ec9e26",
                "#ab4336",
                "#1e4369",
                "#58b982",
              ][i],
            }}
          />
        ))}
        <img
          className="hull"
          src="/art/boat.webp"
          width="520"
          height="347"
          alt=""
        />
        <img
          className="flag"
          src="/art/boat.webp"
          width="520"
          height="347"
          alt=""
        />
      </div>
      <svg viewBox="0 0 240 27" className="wake">
        <path
          d="M2 15q16 3 47 1m26 5q51 6 111 0M12 24h32M39 10q9 4 50 6m60 2q40 0 73-13M173 22l60-11"
          stroke="#feffea"
          fill="none"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}

export function SunsetHarbor() {
  const { go, show } = useTrip();
  return (
    <section className="scene sunset" id="sunset" tabIndex={-1}>
      <div className="night-frame">
        <picture>
          <source media="(max-width:760px)" srcSet="/art/night-mobile.webp" />
          <img className="evening" loading="lazy" src="/art/dusk.webp" alt="" />
        </picture>
        <div className="house-lights" aria-hidden="true">
          {[
            [92.4, 41.8],
            [94, 46],
            [95.2, 47],
            [97, 39],
            [87.5, 49],
            [89.5, 53.2],
            [84.4, 55.6],
            [91.6, 56],
          ].map(([l, t]) => (
            <i key={l} style={{ left: l + "%", top: t + "%" }} />
          ))}
        </div>
        <div className="lantern" />
        <div className="glints">
          {Array.from({ length: 9 }, (_, i) => (
            <i
              key={i}
              style={{
                left: 36 + (i % 3) * 6 + "%",
                top: i * 8 + "%",
                width: 30,
                animationDelay: -i * 0.63 + "s",
              }}
            />
          ))}
        </div>
        <div className="last-call">
          <h2>
            Your next adventure
            <br />
            starts here.
          </h2>
          <PlanButton />
        </div>
        <footer>
          <Brand />
          <p>The world is closer than you think.</p>
          <div>
            <button onClick={() => show("search")}>Destinations</button>
            <button onClick={() => go("pricing")}>Pricing</button>
            <button onClick={() => go("home")}>Back to top</button>
          </div>
        </footer>
      </div>
    </section>
  );
}
