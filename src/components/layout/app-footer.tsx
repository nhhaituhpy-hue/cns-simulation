"use client";

import Link from "next/link";
import type { AuthProfile } from "@/lib/auth/profile";

type AppFooterProps = {
  currentUser: AuthProfile | null;
};

const publicLinks = [
  { href: "/", label: "Trang chủ" },
  { href: "/about", label: "Giới thiệu" },
];

const signedInLinks = [
  { href: "/simulator", label: "Simulator" },
  { href: "/review", label: "Ôn tập" },
  { href: "/student/scenario-exams", label: "Thí sinh" },
];

const adminLinks = [
  { href: "/authoring", label: "Kịch bản" },
  { href: "/admin/scenario-exams", label: "Giám khảo" },
];

function workspaceLinks(role?: AuthProfile["role"]) {
  if (!role) return [];
  return [
    ...signedInLinks,
    ...(role === "admin" ? adminLinks : []),
  ];
}

export function AppFooter({ currentUser }: AppFooterProps) {
  const role = currentUser?.role;
  const links = workspaceLinks(role);

  return (
    <footer data-theme="dark" className="app-footer print:hidden">
      <div className="app-footer__inner">
        <div className="app-footer__grid">
          <div>
            <p className="app-footer__brand-name">
              <span className="app-footer__brand-a">A</span>
              <span className="app-footer__brand-ttech">TTECH</span>
            </p>
            <p className="app-footer__brand-tag">CNS Simulation Lab</p>
            <p className="app-footer__brand-copy">
              Trung tâm Bảo đảm kỹ thuật — môi trường huấn luyện thực hành
              theo phương pháp CBTA, đánh giá năng lực qua tình huống thực tế.
            </p>
          </div>

          <nav aria-label="Điều hướng chân trang">
            <h2 className="app-footer__heading">Điều hướng</h2>
            <ul className="app-footer__list">
              {publicLinks.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className="app-footer__link">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          {links.length > 0 ? (
            <nav aria-label="Không gian làm việc">
              <h2 className="app-footer__heading">Không gian làm việc</h2>
              <ul className="app-footer__list">
                {links.map((link) => (
                  <li key={link.href}>
                    <Link href={link.href} className="app-footer__link">
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ) : (
            <div aria-hidden="true" />
          )}
        </div>

        <div className="app-footer__meta">
          <span>© {new Date().getFullYear()} ATTECH — Trung tâm Bảo đảm kỹ thuật</span>
          <span>Môi trường mô phỏng đào tạo nội bộ</span>
        </div>
      </div>
    </footer>
  );
}
