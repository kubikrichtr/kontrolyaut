<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## Architecture
- Track successful AI listing analyses directly in the existing submit handler through the injected visitor event API; include only the input mode so analytics never receives email, listing text, or URLs.
- AI listing analysis uses `@lovable.dev/ai-gateway` only inside a server function; the browser calls the app function so provider credentials and prompts never enter the client bundle.
- Listing URL imports run inside the existing email/consent-gated analysis function; allowlist marketplace HTTPS hosts on every redirect and bound fetch duration/body size to prevent SSRF and unbounded requests. Parse HTML and vehicle JSON-LD with linkedom server-side, never store imported text or URLs, and fall back to manual text for blocked pages.
- Sauto detail imports use its public same-host item JSON endpoint with ID matching and explicitly selected vehicle fields; never follow Seznam login redirects or include seller contact/profile data in analysis.
