// Render using Go's email-template semantics, without sending mail.
package main

import (
	"bytes"
	"fmt"
	"html"
	"html/template"
	"net/url"
	"regexp"
	"strings"
)

func check(ok bool, label string) {
	if !ok {
		panic(label)
	}
}

func main() {
	defs := []struct{ file, kind, next string }{
		{"confirmation", "email", "/area-personal"},
		{"invite", "invite", "/completar-invitacion"},
		{"magic_link", "magiclink", "/area-personal"},
		{"email_change", "email_change", "/area-personal"},
		{"recovery", "recovery", "/restablecer-contrasena"},
		{"reauthentication", "", ""},
	}
	hrefs := regexp.MustCompile(`href="([^"]+)"`)
	const token = "synthetic-token_A-123"
	for _, base := range []string{"https://tenlo.test", "http://127.0.0.1:3000"} {
		for _, def := range defs {
			input := map[string]string{"SiteURL": base, "TokenHash": token, "Token": "012345"}
			// Including input that is deliberately not allowed in the output catches accidental PII use.
			input["Email"] = "synthetic-person@example.invalid"
			t := template.Must(template.ParseFiles("supabase/templates/" + def.file + ".html"))
			var out bytes.Buffer
			if err := t.Execute(&out, input); err != nil {
				panic(err)
			}
			rendered := out.String()
			check(strings.Contains(rendered, `<html lang="es">`) && strings.Contains(rendered, `name="viewport"`), def.file+" locale/mobile")
			check(strings.Contains(rendered, `src="`+base+"/brand/tenlo-isotipo-192.png\""), def.file+" logo")
			check(!strings.Contains(rendered, "ZgotmplZ") && !strings.Contains(rendered, "{{") && !strings.Contains(rendered, input["Email"]), def.file+" no broken placeholders or recipient PII")
			check(!strings.Contains(rendered, "/auth/v1/verify") && !strings.Contains(rendered, "/auth/callback"), def.file+" not a direct consumption link")
			var actions []string
			for _, match := range hrefs.FindAllStringSubmatch(rendered, -1) {
				link := html.UnescapeString(match[1])
				if link == base {
					continue
				}
				parsed, err := url.Parse(link)
				check(err == nil && parsed.Scheme+"://"+parsed.Host == base, def.file+" origin")
				check(parsed.Path == "/auth/confirmar" && parsed.Fragment == "", def.file+" intermediary")
				params := parsed.Query()
				check(len(params) == 3 && params.Get("token_hash") == token && params.Get("type") == def.kind && params.Get("next") == def.next, def.file+" routing")
				actions = append(actions, link)
			}
			if def.kind == "" {
				check(len(actions) == 0 && strings.Contains(rendered, ">012345</p>") && !strings.Contains(rendered, token), def.file+" OTP only")
			} else {
				check(len(actions) == 2 && actions[0] == actions[1] && !strings.Contains(rendered, ">012345</p>"), def.file+" button/fallback")
			}
		}
	}
	fmt.Println("PASS: seis plantillas, dos orígenes, CTA y alternativa, rutas correctas y OTP sin enlace")
}
