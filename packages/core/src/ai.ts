export interface AiAnalyzeOptions<T> {
  systemPrompt: string;
  userPrompt: string;
  fallback: () => T;
  validate?: (raw: unknown) => T;
  timeoutMs?: number;
}

export interface AiAnalyzeResult<T> {
  mode: "live" | "deterministic-fallback";
  provider: "gemini" | "openai" | "local-engine";
  output: T;
  note?: string;
}

export class AiAdapter {
  getMode(): "live" | "deterministic-fallback" {
    if (process.env.GEMINI_API_KEY?.trim() || process.env.OPENAI_API_KEY?.trim()) {
      return "live";
    }
    return "deterministic-fallback";
  }

  async analyzeStructured<T>(options: AiAnalyzeOptions<T>): Promise<AiAnalyzeResult<T>> {
    const timeoutMs = options.timeoutMs ?? 8000;
    const geminiKey = process.env.GEMINI_API_KEY?.trim();
    const openaiKey = process.env.OPENAI_API_KEY?.trim();

    if (!geminiKey && !openaiKey) {
      return {
        mode: "deterministic-fallback",
        provider: "local-engine",
        output: options.fallback(),
      };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const parseOutput = (rawText: string): T => {
        const parsed: unknown = JSON.parse(rawText);
        if (options.validate) {
          return options.validate(parsed);
        }
        return parsed as T;
      };

      if (geminiKey) {
        const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
        const res = await fetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": geminiKey,
          },
          signal: controller.signal,
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: options.systemPrompt }] },
            contents: [{ role: "user", parts: [{ text: options.userPrompt }] }],
            generationConfig: { responseMimeType: "application/json" },
          }),
        });
        if (!res.ok) {
          throw new Error(`Gemini HTTP ${res.status}`);
        }
        const json = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!text) throw new Error("Empty Gemini response");
        return {
          mode: "live",
          provider: "gemini",
          output: parseOutput(text),
        };
      }

      if (openaiKey) {
        const model = process.env.OPENAI_MODEL || "gpt-4o-mini";
        const res = await fetch("https://api.openai.com/v1/chat/completions", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${openaiKey}`,
          },
          signal: controller.signal,
          body: JSON.stringify({
            model,
            response_format: { type: "json_object" },
            messages: [
              { role: "system", content: options.systemPrompt },
              { role: "user", content: options.userPrompt },
            ],
          }),
        });
        if (!res.ok) {
          throw new Error(`OpenAI HTTP ${res.status}`);
        }
        const json = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const text = json.choices?.[0]?.message?.content;
        if (!text) throw new Error("Empty OpenAI response");
        return {
          mode: "live",
          provider: "openai",
          output: parseOutput(text),
        };
      }
    } catch (err) {
      return {
        mode: "deterministic-fallback",
        provider: "local-engine",
        output: options.fallback(),
        note: err instanceof Error ? `Live provider fallback: ${err.message}` : "Live provider fallback",
      };
    } finally {
      clearTimeout(timer);
    }

    return {
      mode: "deterministic-fallback",
      provider: "local-engine",
      output: options.fallback(),
    };
  }
}
