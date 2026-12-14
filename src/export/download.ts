import writeExcelFile from 'write-excel-file/universal-single-thread'
import type { Requirement, Role } from '../types/models'
import { buildFileName, buildWorkbook, exportBlockedReason } from './workbook'

export class ExportError extends Error {}

/**
 * 纯前端生成 .xlsx Blob；不发起任何网络请求。
 * 库在浏览器使用 fflate 压缩，单线程模式避免 Worker 兼容问题。
 */
export async function createWorkbookBlob(
  requirement: Requirement,
  role: Role,
  exportedAt: Date = new Date(),
): Promise<{ blob: Blob; fileName: string }> {
  const blocked = exportBlockedReason(requirement)
  if (blocked) throw new ExportError(blocked)
  const sheets = buildWorkbook(requirement, role, exportedAt)
  try {
    const blob = await (
      writeExcelFile as unknown as (
        data: unknown,
      ) => { toBlob: () => Promise<Blob> }
    )(sheets).toBlob()
    return { blob, fileName: buildFileName(requirement, exportedAt) }
  } catch (error) {
    if (error instanceof ExportError) throw error
    throw new ExportError(
      `生成 Excel 失败：${error instanceof Error ? error.message : '未知错误'}`,
    )
  }
}

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  if (typeof document === 'undefined') throw new ExportError('当前环境不支持文件下载')
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.rel = 'noopener'
  link.style.display = 'none'
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function exportRequirementExcel(
  requirement: Requirement,
  role: Role,
  exportedAt: Date = new Date(),
): Promise<string> {
  const { blob, fileName } = await createWorkbookBlob(requirement, role, exportedAt)
  try {
    triggerBlobDownload(blob, fileName)
  } catch (error) {
    throw new ExportError(
      `下载失败：${error instanceof Error ? error.message : '浏览器可能拦截了下载'}`,
    )
  }
  return fileName
}
