const documentService = require("../services/document.service");
const documentExpiryService = require("../services/document-expiry.service");
const { sendSuccess, sendCreated } = require("../utils/response.util");
const { validateUpload, validateVerify, validateReview } = require("../validators/document.validator");

const upload = async (req, res, next) => {
    try {
        if (!req.file) {
            return res.status(400).json({ success: false, code: "NO_FILE", message: "No file was uploaded." });
        }
        validateUpload(req.body);
        const doc = await documentService.uploadDocument(req.file, req.body, req.user.userId, req.user);
        sendCreated(res, { message: "Document uploaded successfully.", data: doc });
    } catch (err) {
        next(err);
    }
};

const replace = async (req, res, next) => {
    try {
        if (!req.file) {
            return res.status(400).json({ success: false, code: "NO_FILE", message: "No file was uploaded." });
        }
        const doc = await documentService.replaceDocument(req.params.id, req.file, req.body, req.user.userId, req.user);
        sendSuccess(res, { message: "Document replaced successfully with new version.", data: doc });
    } catch (err) {
        next(err);
    }
};

const review = async (req, res, next) => {
    try {
        validateReview(req.body);
        const doc = await documentService.reviewDocument(req.params.id, req.body, req.user);
        sendSuccess(res, { message: `Document review saved (${doc.status.toLowerCase()}).`, data: doc });
    } catch (err) {
        next(err);
    }
};

const getHistory = async (req, res, next) => {
    try {
        const doc = await documentService.getDocumentHistory(req.params.id, req.user);
        sendSuccess(res, { data: doc });
    } catch (err) {
        next(err);
    }
};

const listProfiles = async (req, res, next) => {
    try {
        const profiles = await documentService.listStudentProfiles(req.query, req.user);
        sendSuccess(res, { data: profiles });
    } catch (err) {
        next(err);
    }
};

const getExpiryAlerts = async (req, res, next) => {
    try {
        documentExpiryService.maybeRunThrottledExpirySweep();
        const result = await documentExpiryService.getDocumentExpiryAlerts(req.user);
        sendSuccess(res, { data: result });
    } catch (err) {
        next(err);
    }
};

const getOne = async (req, res, next) => {
    try {
        const doc = await documentService.getDocumentById(req.params.id, req.user);
        sendSuccess(res, { data: doc });
    } catch (err) {
        next(err);
    }
};

const list = async (req, res, next) => {
    try {
        const result = await documentService.listDocuments(req.query, req.user);
        sendSuccess(res, { data: result });
    } catch (err) {
        next(err);
    }
};

const download = async (req, res, next) => {
    try {
        const { buffer, originalName, mimeType } = await documentService.downloadDocument(req.params.id, req.user);
        // Use "inline" so the browser renders the file natively in a new tab
        // (PDFs open as PDFs, images display as images). Pass ?download=true to force save.
        const forceDownload = req.query.download === 'true';
        const disposition = forceDownload
            ? `attachment; filename="${originalName}"`
            : `inline; filename="${originalName}"`;
        res.set({
            "Content-Type": mimeType,
            "Content-Disposition": disposition,
            "Content-Length": buffer.length,
        });
        res.send(buffer);
    } catch (err) {
        next(err);
    }
};

const verify = async (req, res, next) => {
    try {
        validateVerify(req.body);
        const doc = await documentService.verifyDocument(req.params.id, req.body, req.user.userId, req.user);
        sendSuccess(res, { message: `Document ${doc.status.toLowerCase()}.`, data: doc });
    } catch (err) {
        next(err);
    }
};

const rename = async (req, res, next) => {
    try {
        const doc = await documentService.renameDocument(req.params.id, req.body, req.user);
        sendSuccess(res, { message: "Document renamed.", data: doc });
    } catch (err) {
        next(err);
    }
};

const update = async (req, res, next) => {
    try {
        const doc = await documentService.updateDocument(req.params.id, req.body, req.user);
        sendSuccess(res, { message: "Document updated.", data: doc });
    } catch (err) {
        next(err);
    }
};

const remove = async (req, res, next) => {
    try {
        await documentService.deleteDocument(req.params.id, req.user);
        sendSuccess(res, { message: "Document deleted." });
    } catch (err) {
        next(err);
    }
};

module.exports = {
    upload,
    replace,
    review,
    getHistory,
    listProfiles,
    getExpiryAlerts,
    getOne,
    list,
    download,
    verify,
    rename,
    update,
    remove,
};

