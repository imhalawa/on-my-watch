export type TextFieldProps = {
  id: string
  value: string
  onChange: (text: string) => unknown
  onSubmit?: (text: string) => unknown
  placeholder?: string
  /** Cells wide. Absent, it fills the row. */
  width?: number
  unit?: string
}
