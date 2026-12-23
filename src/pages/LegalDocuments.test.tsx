import { setAdminToken, clearAdminToken } from "../lib/tokenStore";
import { expect, test, describe, afterEach, spyOn } from "bun:test";
import { render, screen, cleanup, waitFor, fireEvent } from "@testing-library/react";
import LegalDocuments from "./LegalDocuments";
import { AuthProvider } from "../contexts/AuthContext";
import * as apiModule from "../services/api";
import type { LegalDocumentRow } from "@shared/types";

function renderPage() {
  return render(
    <AuthProvider>
      <LegalDocuments />
    </AuthProvider>
  );
}

describe("LegalDocuments Page (#403)", () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
    clearAdminToken();
  });

  test("renders 3 governance tabs, expired badge, upload dialog, and delete confirm dialog", async () => {
    setAdminToken("test-token");
    localStorage.setItem("role", "admin");

    const sampleDocs: LegalDocumentRow[] = [
      {
        id: "doc-1",
        category: "legalitas",
        subType: "izin_simpan_pinjam",
        title: "Izin Simpan Pinjam 2024",
        documentNumber: "ISP-001",
        version: "v1.0",
        issuedDate: "2024-01-01",
        expiresAt: "2024-12-31",
        status: "Aktif",
        isMemberVisible: false,
        fileUrl: "/uploads/documents/isp.pdf",
        fileName: "isp.pdf",
        createdAt: "2024-01-01T00:00:00Z",
        updatedAt: "2024-01-01T00:00:00Z",
      },
    ];

    const getSpy = spyOn(apiModule.api, "get").mockResolvedValue(sampleDocs);

    try {
      renderPage();

      await waitFor(() => {
        expect(screen.getByText("Izin Simpan Pinjam 2024")).toBeTruthy();
      });

      expect(screen.getByRole("button", { name: "Legalitas Badan Hukum" })).toBeTruthy();
      expect(screen.getByRole("button", { name: "AD & ART" })).toBeTruthy();
      expect(screen.getByRole("button", { name: "SOP" })).toBeTruthy();
      expect(screen.getByText("Kedaluwarsa")).toBeTruthy();

      // Switch to AD & ART tab
      fireEvent.click(screen.getByRole("button", { name: "AD & ART" }));
      await waitFor(() => {
        expect(getSpy).toHaveBeenCalledWith(expect.stringContaining("category=ad_art"));
      });

      // Open delete confirm dialog
      const deleteBtn = screen.getByRole("button", { name: "Hapus" });
      fireEvent.click(deleteBtn);
      expect(screen.getByText("Hapus Dokumen Legalitas?")).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "Batal" }));

      // Open upload dialog
      fireEvent.click(screen.getByRole("button", { name: "Unggah Dokumen" }));
      expect(screen.getByText("Unggah Dokumen Legalitas & Tata Kelola")).toBeTruthy();
    } finally {
      getSpy.mockRestore();
    }
  });
});
