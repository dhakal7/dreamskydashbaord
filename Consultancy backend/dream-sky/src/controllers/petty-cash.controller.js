const pettyCashService = require("../services/petty-cash.service");
const pettyCashExcelService = require("../services/petty-cash-excel.service");
const { sendSuccess, sendCreated } = require("../utils/response.util");
const AppError = require("../utils/apiError");

const list = async (req, res, next) => {
    try {
        const result = await pettyCashService.listPettyCash(req.query, req.user);
        sendSuccess(res, { data: result });
    } catch (err) {
        next(err);
    }
};

const create = async (req, res, next) => {
    try {
        const entry = await pettyCashService.createPettyCashEntry(req.body, req.user);
        sendCreated(res, { message: "Petty cash entry recorded.", data: entry });
    } catch (err) {
        next(err);
    }
};

const bulkImport = async (req, res, next) => {
    try {
        const result = await pettyCashService.bulkImportPettyCash(
            req.body?.entries,
            req.user,
            { branchId: req.body?.branchId }
        );
        sendCreated(res, {
            message: `Imported ${result.importedCount} historical petty cash entries.`,
            data: result,
        });
    } catch (err) {
        next(err);
    }
};

const voidEntry = async (req, res, next) => {
    try {
        const entry = await pettyCashService.voidPettyCashEntry(req.params.id, req.body, req.user);
        sendSuccess(res, { message: "Petty cash entry voided.", data: entry });
    } catch (err) {
        next(err);
    }
};

const parseFile = async (req, res, next) => {
    try {
        if (!req.file || !req.file.buffer) {
            throw AppError.badRequest("Please upload an Excel (.xlsx, .xls) or CSV file.", "FILE_REQUIRED");
        }
        const parsed = pettyCashExcelService.parsePettyCashWorkbook(req.file.buffer);
        sendSuccess(res, { data: parsed });
    } catch (err) {
        next(err);
    }
};

const downloadTemplate = async (_req, res, next) => {
    try {
        const buffer = pettyCashExcelService.buildSamplePettyCashWorkbook();
        res.setHeader(
            "Content-Type",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        );
        res.setHeader(
            "Content-Disposition",
            'attachment; filename="dreamsky-petty-cash-template.xlsx"'
        );
        res.send(buffer);
    } catch (err) {
        next(err);
    }
};

module.exports = { list, create, bulkImport, voidEntry, parseFile, downloadTemplate };
