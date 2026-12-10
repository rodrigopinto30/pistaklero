import { describe, expect, it, vi } from "vitest";
import { fetchBoard } from "./providers";

function fakeFetch(body: unknown, status = 200) {
  return vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));
}

describe("fetchBoard", () => {
  it("Greenhouse: oferta remota con contenido escapado", async () => {
    const fetchImpl = fakeFetch({
      jobs: [
        {
          id: 6231864004,
          title: "Account Executive, Commercial",
          absolute_url: "https://job-boards.greenhouse.io/vercel/jobs/6231864004",
          language: "en",
          location: { name: "Remote - Germany" },
          offices: [{ name: "Remote - Germany", location: "Berlin, Berlin, Germany" }],
          content: "&lt;p&gt;Vercel is the agentic infrastructure company.&lt;/p&gt;",
        },
        { id: 2, title: "Sin URL" },
      ],
    });
    const result = await fetchBoard("greenhouse", "vercel", fetchImpl);
    expect(fetchImpl).toHaveBeenCalledWith("https://boards-api.greenhouse.io/v1/boards/vercel/jobs?content=true", expect.anything());
    expect(result).toEqual({
      ok: true,
      skipped: 1,
      jobs: [
        {
          externalId: "6231864004",
          title: "Account Executive, Commercial",
          url: "https://job-boards.greenhouse.io/vercel/jobs/6231864004",
          summary: "Vercel is the agentic infrastructure company.",
          language: "en",
          seniority: "semi_senior",
          employmentType: "full_time",
          workMode: "remote",
          countries: ["DE"],
          regions: [],
          city: null,
        },
      ],
    });
  });

  it("una oferta en varias ubicaciones guarda todos los países", async () => {
    const greenhouse = await fetchBoard(
      "greenhouse",
      "acme",
      fakeFetch({
        jobs: [
          {
            id: 1,
            title: "Backend Engineer",
            absolute_url: "https://job-boards.greenhouse.io/acme/jobs/1",
            location: { name: "Remote - Argentina; Remote - Uruguay" },
            offices: [{ name: "Mexico City", location: "Ciudad de México, Mexico" }],
            content: "Remote team.",
          },
        ],
      })
    );
    expect(greenhouse.ok && greenhouse.jobs[0].countries).toEqual(["MX", "AR", "UY"]);

    const workable = await fetchBoard(
      "workable",
      "acme",
      fakeFetch({
        jobs: [
          {
            shortcode: "AB12",
            title: "QA Analyst",
            url: "https://apply.workable.com/j/AB12",
            telecommuting: true,
            locations: [{ countryCode: "AR" }, { countryCode: "UY" }, { countryCode: "AR" }],
          },
        ],
      })
    );
    expect(workable.ok && workable.jobs[0].countries).toEqual(["AR", "UY"]);

    // "Atlanta, Georgia" es EE.UU.; un dato secundario con otra forma se ignora (la oferta no se saltea).
    const lever = await fetchBoard(
      "lever",
      "acme",
      fakeFetch([
        {
          id: "l1",
          text: "Support Engineer",
          hostedUrl: "https://jobs.lever.co/acme/l1",
          workplaceType: "onsite",
          categories: { location: "Atlanta, Georgia", allLocations: ["Atlanta, Georgia", "Tbilisi, Georgia", null] },
        },
      ])
    );
    expect(lever.ok && lever.jobs[0].countries).toEqual(["US", "GE"]);
    const ashby = await fetchBoard(
      "ashby",
      "acme",
      fakeFetch({ jobs: [{ id: "a1", title: "Data Engineer", jobUrl: "https://jobs.ashbyhq.com/acme/a1", isRemote: true, location: "Remote - Chile", secondaryLocations: "raro" }] })
    );
    expect(ashby.ok && ashby.jobs[0].countries).toEqual(["CL"]);

    // "Remote - LATAM": la región, no sus países.
    const latam = await fetchBoard(
      "greenhouse",
      "acme",
      fakeFetch({ jobs: [{ id: 9, title: "Frontend Engineer", absolute_url: "https://job-boards.greenhouse.io/acme/jobs/9", location: { name: "Remote - LATAM" }, content: "x" }] })
    );
    expect(latam.ok && latam.jobs[0]).toMatchObject({ workMode: "remote", countries: [], regions: ["latam"] });
  });

  it("Lever: híbrida con sueldo y país", async () => {
    const result = await fetchBoard(
      "lever",
      "leverdemo",
      fakeFetch([
        {
          id: "ad208490-4052-4f91-a57e-433f2d1e484b",
          text: "Customer Success Manager",
          hostedUrl: "https://jobs.lever.co/leverdemo/ad208490",
          descriptionPlain: "This is a test job for our team.",
          country: "US",
          workplaceType: "hybrid",
          categories: { commitment: "Regular Full Time (Salary)", location: "Atlanta, Georgia" },
          salaryRange: { min: 85000, max: 175000, currency: "USD", interval: "per-year-salary" },
        },
      ])
    );
    expect(result.ok && result.jobs[0]).toMatchObject({
      workMode: "hybrid",
      countries: ["US"],
      city: "Atlanta",
      salaryMin: 85000,
      salaryMax: 175000,
      salaryCurrency: "USD",
      salaryPeriod: "year",
    });
  });

  it("Ashby: toma el sueldo de la compensación y saltea las no listadas", async () => {
    const result = await fetchBoard(
      "ashby",
      "ashby",
      fakeFetch({
        jobs: [
          {
            id: "7458d4e9",
            title: "Engineering Manager - EU",
            jobUrl: "https://jobs.ashbyhq.com/Ashby/7458d4e9",
            employmentType: "FullTime",
            workplaceType: "Remote",
            isRemote: true,
            isListed: true,
            descriptionPlain: "Hi, I'm the director of engineering.",
            address: { postalAddress: { addressCountry: "European Union", addressLocality: "" } },
            compensation: {
              compensationTiers: [
                {
                  components: [
                    { compensationType: "Bonus", interval: "1 YEAR", currencyCode: "EUR", minValue: null, maxValue: null },
                    { compensationType: "Salary", interval: "1 YEAR", currencyCode: "EUR", minValue: 150000, maxValue: 250000 },
                  ],
                },
              ],
            },
          },
          { id: "oculta", title: "Oculta", jobUrl: "https://jobs.ashbyhq.com/Ashby/oculta", isListed: false },
        ],
      })
    );
    expect(result).toMatchObject({ ok: true, skipped: 1 });
    expect(result.ok && result.jobs[0]).toMatchObject({ workMode: "remote", countries: [], salaryMin: 150000, salaryCurrency: "EUR" });
  });

  it("Workable: presencial con país por código", async () => {
    const result = await fetchBoard(
      "workable",
      "careers",
      fakeFetch({
        name: "Workable",
        jobs: [
          {
            shortcode: "DFE5C996FC",
            title: "Regional Marketing Manager, Northern Europe",
            url: "https://apply.workable.com/j/DFE5C996FC",
            employment_type: "Full-time",
            experience: "Mid-Senior level",
            telecommuting: false,
            country: "United Kingdom",
            city: "London",
            locations: [{ countryCode: "GB", city: "London" }],
            description: "<p>Workable is a software company.</p>",
          },
        ],
      })
    );
    expect(result.ok && result.jobs[0]).toMatchObject({ workMode: "onsite", countries: ["GB"], city: "London", seniority: "semi_senior" });
  });

  it("informa los errores sin tirar excepciones", async () => {
    expect(await fetchBoard("lever", "../etc/passwd", fakeFetch([]))).toEqual({ ok: false, code: "invalid_token" });
    expect(await fetchBoard("lever", "nope", fakeFetch({}, 404))).toEqual({ ok: false, code: "not_found" });
    expect(await fetchBoard("lever", "nope", fakeFetch({}, 503))).toEqual({ ok: false, code: "unavailable" });
    expect(await fetchBoard("greenhouse", "x", fakeFetch({ nope: true }))).toEqual({ ok: false, code: "invalid_response" });
    const failing = vi.fn(async () => {
      throw new Error("network");
    });
    expect(await fetchBoard("ashby", "x", failing)).toEqual({ ok: false, code: "unavailable" });
  });

  it("codifica el identificador en la URL", async () => {
    const fetchImpl = fakeFetch({ jobs: [] });
    await fetchBoard("workable", "mi.empresa_1", fetchImpl);
    expect(fetchImpl).toHaveBeenCalledWith("https://apply.workable.com/api/v1/widget/accounts/mi.empresa_1?details=true", expect.anything());
  });
});
