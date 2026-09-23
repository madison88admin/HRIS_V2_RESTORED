import { generateBlankPeTemplate } from './peTemplatePdf.js'

/**
 * Controller for downloading blank PE form templates
 */
export const downloadPeTemplateController = async (req, res, next) => {
  try {
    const { type } = req.query // 'regular' or 'leadership'
    const isLeadership = type === 'leadership'

    const pdfBuffer = await generateBlankPeTemplate({ isLeadership })

    const filename = isLeadership
      ? 'PE-Form-Leadership-Template.pdf'
      : 'PE-Form-Regular-Template.pdf'

    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
    res.send(pdfBuffer)
  } catch (error) {
    next(error)
  }
}
