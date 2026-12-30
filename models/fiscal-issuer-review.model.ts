import mongoose,{Schema,type InferSchemaType,type Model} from 'mongoose';
/** Auditoría inmutable de revisión humana de emisores TesteCF. No es validación automática DGII. */
const schema=new Schema({environment:{type:String,enum:['testecf'],required:true,immutable:true},issuerTaxId:{type:String,required:true,immutable:true},reviewedBy:{type:String,required:true,immutable:true},authorizationSha256:{type:String,required:true,immutable:true,match:/^[a-f0-9]{64}$/},reference:{type:String,required:true,immutable:true,maxlength:250},reviewedAt:{type:Date,required:true,immutable:true}},{strict:'throw'});
schema.index({environment:1,issuerTaxId:1},{unique:true});
schema.pre(['updateOne','updateMany','findOneAndUpdate','replaceOne','findOneAndReplace','deleteOne','deleteMany','findOneAndDelete'],function(){throw new Error('H1_ISSUER_REVIEW_APPEND_ONLY')});
export type FiscalIssuerReviewRecord=InferSchemaType<typeof schema>;
export const FiscalIssuerReview:Model<FiscalIssuerReviewRecord>=mongoose.models.FiscalIssuerReview||mongoose.model('FiscalIssuerReview',schema);
